package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"sync"
	"time"

	pb "iiot-manager/pb" // <-- KENDİ MODÜL İSMİNE GÖRE DÜZELT! (Örn: edge/pb vb.)

	"github.com/segmentio/kafka-go"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	_ "modernc.org/sqlite"
)

// --- VERİ YAPILARI ---

type DeviceConfig struct {
	ID          string `json:"id"`
	Protocol    string `json:"protocol"`
	IPAddress   string `json:"ip_address"`
	PollRateMs  int    `json:"poll_rate_ms"`
	NodeAddress string `json:"node_address"`
	AgentURL    string `json:"agent_url"` // YENİ: Hangi Ajan?
}

type Agent struct {
	ID       string `json:"id"`
	URL      string `json:"url"`
	LastSeen string `json:"last_seen"`
	Status   string `json:"status"` // "online" veya "offline"
}

type Payload struct {
	DeviceID  string  `json:"device_id"`
	Value     float64 `json:"value"`
	Timestamp string  `json:"timestamp"`
	Quality   string  `json:"quality"`
}

// --- GLOBAL DEĞİŞKENLER ---

var activeStreams = make(map[string]context.CancelFunc)
var agentConnections = make(map[string]pb.EdgeWorkerClient) // YENİ: Ajan Bağlantı Havuzu
var mu sync.Mutex

// --- ANA FONKSİYON ---

func main() {
	log.Println("🚦 Go Manager Başlatılıyor (Otonom Ajan Keşfi Aktif)...")

	kafkaWriter := &kafka.Writer{
		Addr:                   kafka.TCP("127.0.0.1:9092"),
		Balancer:               &kafka.LeastBytes{},
		AllowAutoTopicCreation: true,
	}
	defer kafkaWriter.Close()

	db := initDB()
	defer db.Close()

	// 1. HTTP Sunucusunu Başlat (UI ve Heartbeat için)
	go startHTTPServer(db)

	// 2. 🎯 YENİ: Ölü Ajan Temizleyici (15 saniyedir ses vermeyenleri offline yap)
	go func() {
		for {
			db.Exec(`UPDATE agents SET status = 'offline' WHERE datetime(last_seen) <= datetime('now', '-15 seconds')`)
			time.Sleep(5 * time.Second)
		}
	}()

	log.Println("🔍 Veritabanı dinleniyor ve Cihazlar Ajanlara atanıyor...")

	// 3. Ana Orkestrasyon Döngüsü
	for {
		devices := getDevicesFromDB(db)

		for _, dev := range devices {
			mu.Lock()
			if _, exists := activeStreams[dev.ID]; exists {
				mu.Unlock()
				continue // Zaten çalışıyor
			}

			ctx, cancel := context.WithCancel(context.Background())
			activeStreams[dev.ID] = cancel
			mu.Unlock()

			// Cihazın atanmış olduğu ajana bağlanmayı dene
			client := getAgentClient(dev.AgentURL)
			if client != nil {
				log.Printf("✨ BAŞLATILIYOR: %s -> Ajan: %s", dev.ID, dev.AgentURL)
				go startDeviceStream(ctx, client, dev, kafkaWriter)
			} else {
				log.Printf("⚠️ %s cihazı başlatılamadı, %s ajanı ulaşılamaz durumda.", dev.ID, dev.AgentURL)
				cancel() // Bağlanılamadıysa iptal et
				mu.Lock()
				delete(activeStreams, dev.ID)
				mu.Unlock()
			}
		}
		time.Sleep(3 * time.Second)
	}
}

// --- HTTP SUNUCUSU VE ROTALAR ---

func startHTTPServer(db *sql.DB) {
	// 1. CİHAZ YÖNETİMİ ROTASI
	http.HandleFunc("/api/devices", func(w http.ResponseWriter, r *http.Request) {
		setCORS(w)
		if r.Method == "OPTIONS" {
			return
		}

		if r.Method == "GET" {
			json.NewEncoder(w).Encode(getDevicesFromDB(db))
			return
		}

		if r.Method == "POST" {
			var dev DeviceConfig
			json.NewDecoder(r.Body).Decode(&dev)
			_, err := db.Exec("INSERT INTO devices (id, protocol, ip_address, poll_rate_ms, node_address, agent_url) VALUES (?, ?, ?, ?, ?, ?)",
				dev.ID, dev.Protocol, dev.IPAddress, dev.PollRateMs, dev.NodeAddress, dev.AgentURL)
			if err != nil {
				http.Error(w, "Ekleme hatası", 500)
				return
			}
			w.WriteHeader(http.StatusCreated)
		}

		if r.Method == "DELETE" {
			id := r.URL.Query().Get("id")
			db.Exec("DELETE FROM devices WHERE id = ?", id)

			mu.Lock()
			if cancel, exists := activeStreams[id]; exists {
				cancel()
				delete(activeStreams, id)
				log.Printf("🛑 DURDURULDU: %s cihazının veri akışı kesildi.", id)
			}
			mu.Unlock()
			w.WriteHeader(http.StatusOK)
		}
	})

	// 2. 🎯 YENİ: AJAN LİSTESİ ROTASI (UI İÇİN)
	http.HandleFunc("/api/agents", func(w http.ResponseWriter, r *http.Request) {
		setCORS(w)
		if r.Method == "OPTIONS" {
			return
		}

		rows, _ := db.Query("SELECT id, url, last_seen, status FROM agents")
		defer rows.Close()
		var agents []Agent
		for rows.Next() {
			var a Agent
			rows.Scan(&a.ID, &a.URL, &a.LastSeen, &a.Status)
			agents = append(agents, a)
		}
		json.NewEncoder(w).Encode(agents)
	})

	// 3. 🎯 YENİ: RUST'TAN GELEN KALP ATIŞI (HEARTBEAT) ROTASI
	http.HandleFunc("/api/agents/heartbeat", func(w http.ResponseWriter, r *http.Request) {
		setCORS(w)
		if r.Method == "OPTIONS" {
			return
		}

		if r.Method == "POST" {
			var a Agent
			json.NewDecoder(r.Body).Decode(&a)

			// Ajanı ekle veya son görülme zamanını güncelle (SQLite Upsert)
			query := `INSERT INTO agents (id, url, last_seen, status) 
					  VALUES (?, ?, CURRENT_TIMESTAMP, 'online') 
					  ON CONFLICT(id) DO UPDATE SET 
					  url=excluded.url, last_seen=CURRENT_TIMESTAMP, status='online'`
			db.Exec(query, a.ID, a.URL)
			w.WriteHeader(http.StatusOK)
		}
	})

	log.Fatal(http.ListenAndServe(":8080", nil))
}

func setCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

// --- gRPC VE KAFKA İŞLEMLERİ ---

func getAgentClient(agentURL string) pb.EdgeWorkerClient {
	mu.Lock()
	defer mu.Unlock()

	if client, exists := agentConnections[agentURL]; exists {
		return client
	}

	conn, err := grpc.NewClient(agentURL, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return nil
	}

	client := pb.NewEdgeWorkerClient(conn)
	agentConnections[agentURL] = client
	return client
}

func startDeviceStream(ctx context.Context, client pb.EdgeWorkerClient, dev DeviceConfig, kw *kafka.Writer) {
	req := &pb.ReadCommand{
		DeviceId:    dev.ID,
		Protocol:    dev.Protocol,
		IpAddress:   dev.IPAddress,
		PollRateMs:  int32(dev.PollRateMs),
		NodeAddress: dev.NodeAddress,
	}

	stream, err := client.StreamPlcData(ctx, req)
	if err != nil {
		return
	}

	topicName := fmt.Sprintf("plc-%s", dev.ID)

	for {
		data, err := stream.Recv()

		if ctx.Err() != nil {
			break
		}
		if err == io.EOF || err != nil {
			break
		}

		payload := Payload{
			DeviceID:  data.DeviceId,
			Value:     data.Value,
			Timestamp: data.Timestamp,
			Quality:   data.Quality,
		}
		jsonData, _ := json.Marshal(payload)

		kw.WriteMessages(context.Background(), kafka.Message{
			Topic: topicName,
			Key:   []byte(data.DeviceId),
			Value: jsonData,
		})
	}
}

// --- VERİTABANI İŞLEMLERİ ---

func initDB() *sql.DB {
	db, _ := sql.Open("sqlite", "./devices.db")

	// Cihazlar Tablosu
	createDevicesTableSQL := `CREATE TABLE IF NOT EXISTS devices ("id" TEXT PRIMARY KEY, "protocol" TEXT, "ip_address" TEXT, "poll_rate_ms" INTEGER, "node_address" TEXT, "agent_url" TEXT);`
	db.Exec(createDevicesTableSQL)

	// Ajanlar Tablosu
	createAgentsTableSQL := `CREATE TABLE IF NOT EXISTS agents ("id" TEXT PRIMARY KEY, "url" TEXT, "last_seen" DATETIME, "status" TEXT);`
	db.Exec(createAgentsTableSQL)

	return db
}

func getDevicesFromDB(db *sql.DB) []DeviceConfig {
	rows, _ := db.Query("SELECT id, protocol, ip_address, poll_rate_ms, node_address, agent_url FROM devices")
	defer rows.Close()
	var devices []DeviceConfig
	for rows.Next() {
		var dev DeviceConfig
		rows.Scan(&dev.ID, &dev.Protocol, &dev.IPAddress, &dev.PollRateMs, &dev.NodeAddress, &dev.AgentURL)
		devices = append(devices, dev)
	}
	return devices
}
