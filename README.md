# 🏭 Endüstriyel Edge Yöneticisi (Industrial Edge Manager)

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Go](https://img.shields.io/badge/Go-1.21+-00ADD8?logo=go)
![Rust](https://img.shields.io/badge/Rust-1.70+-000000?logo=rust)
![React](https://img.shields.io/badge/React-18.2-61DAFB?logo=react)
![Kafka](https://img.shields.io/badge/Kafka-Ready-231F20?logo=apachekafka)

Endüstriyel Edge Yöneticisi, fabrikalardaki (OT) PLC ve sensörlerden yüksek hızda veri okuyup, bu verileri merkezi bir IT altyapısına (Kafka) güvenli ve ölçeklenebilir bir şekilde aktarmak için tasarlanmış **dağıtık (distributed) bir IIoT (Industrial IoT) mimarisidir.**

Purdue Endüstriyel Güvenlik Modeli'ne uygun olarak tasarlanmış olup, **IT (Go/React)** ve **OT (Rust)** katmanlarını birbirinden izole eder.

---

## ✨ Temel Özellikler

*   **🚀 Yüksek Performanslı OT Ajanları (Rust):** PLC'lerden (Siemens S7, Modbus TCP vb.) milisaniyeler seviyesinde veri okumak için bellek güvenli ve asenkron (Tokio) Rust ajanları.
*   **🧠 Akıllı Orkestrasyon (Go Manager):** Ajanları yöneten, veritabanını (SQLite) tutan ve verileri Kafka'ya basan merkezi beyin.
*   **⚖️ Otomatik Yük Dengeleme (Load Balancing):** Kullanıcı arayüzden cihaz eklediğinde, Go Manager arka planda en az yüke sahip ajanı bulur ve görevi otomatik atar.
*   **🚑 Kendi Kendini İyileştirme (Self-Healing & Failover):** Bir Rust ajanı çöker veya ağdan koparsa, üzerindeki okuma görevleri otomatik olarak diğer aktif ajanlara devredilir. Sıfır veri kaybı!
*   **💓 Otomatik Keşif (Auto-Discovery):** Ajanlar çalıştırıldığı an merkeze "Heartbeat" gönderir ve arayüzde anında görünür hale gelir.
*   **📊 Canlı İzleme (Real-time SCADA UI):** React ve WebSocket teknolojisi ile sahadan akan verileri milisaniyelik gecikmeyle (Zero-Latency) canlı grafikler (Recharts) üzerinde izleme imkanı.

---

## 🏗️ Sistem Mimarisi

Sistem 3 ana bileşenden oluşur:

1.  **UI Dashboard (React/Vite):** Kullanıcının cihaz (PLC) eklediği, ajan durumlarını takip ettiği ve akan veriyi canlı izlediği arayüz.
2.  **IT Manager (Go):** REST API ve WebSocket sunucusu. Ajanların (Rust) durumunu takip eder (Heartbeat), gRPC üzerinden görev dağıtır ve toplanan verileri Kafka'ya yazar.
3.  **OT Edge Workers (Rust):** Fabrika sahasında (Edge) çalışan, doğrudan PLC'ler ile haberleşen hafif (lightweight) ajanlar.

*(Mimari diyagramı eklemek istersen buraya PlantUML veya resim linkini koyabilirsin)*

---

## 🚀 Kurulum ve Çalıştırma (Geliştirici Ortamı)

Projeyi yerel ortamınızda çalıştırmak için aşağıdaki adımları sırasıyla uygulayın.

### Gereksinimler
*   [Go](https://golang.org/dl/) (v1.21 veya üzeri)
*   [Rust & Cargo](https://rustup.rs/)
*   [Node.js](https://nodejs.org/) (v18 veya üzeri)
*   [Docker & Docker Compose](https://www.docker.com/) (Kafka ve Zookeeper için)

### 1. Altyapıyı Başlatın (Kafka & Zookeeper)
```bash
# Proje ana dizininde
docker-compose up -d

cd go-manager
go mod tidy
go run main.go
# Go Manager 8080 portunda çalışmaya başlayacaktır.

cd ui-dashboard
npm install
npm run dev
# Tarayıcınızda http://localhost:5173 adresine gidin.

cd rust-worker
cargo build

# Terminal 1 (Ajan 1):
cargo run -- 50051

# Terminal 2 (Ajan 2):
cargo run -- 50052


Kullanım Senaryosu (Nasıl Test Edilir?)
Arayüzü açın ve en az 1 adet Rust ajanının çalıştığından (yeşil yandığından) emin olun.
"Yeni Cihaz Ekle" formunu doldurun:
Cihaz ID: Motor_Sicaklik_1
Protokol: S7 (Şu an simüle edilmektedir)
Hız (ms): 500
IP Adresi: 192.168.0.10
Okunacak Adres: DB1.DBD0
"Cihazı Başlat" butonuna tıklayın.
Go Manager görevi en uygun ajana atayacak ve arayüzdeki "Canlı Veri İzleme" grafiğinde veriler sağdan sola doğru akmaya başlayacaktır!
Kaos Testi (Failover): Veri akarken çalışan Rust ajanını terminalden kapatın (Ctrl+C). Sistemin 15 saniye içinde diğer aktif ajana nasıl geçiş yaptığını izleyin.

Kullanılan Teknolojiler
Backend (IT): Go, gRPC, Gorilla WebSocket, SQLite (modernc.org/sqlite)
Edge/Worker (OT): Rust, Tokio, Tonic (gRPC), Reqwest
Frontend (UI): React, Vite, Tailwind CSS, Recharts, Lucide Icons
Message Broker: Apache Kafka, Zookeeper


Bu proje MIT Lisansı altında lisanslanmıştır.
