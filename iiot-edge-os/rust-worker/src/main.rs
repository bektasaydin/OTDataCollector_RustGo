use chrono::Utc;
use std::time::Duration;
use tokio::time::interval;
use tokio_stream::wrappers::ReceiverStream;
use tonic::{transport::Server, Request, Response, Status};
use std::env;


// Proto'dan üretilen kodları dahil et
pub mod iiot {
    tonic::include_proto!("iiot");
}

use iiot::edge_worker_server::{EdgeWorker, EdgeWorkerServer};
use iiot::{ReadCommand, SensorData};

#[derive(Debug, Default)]
pub struct MyEdgeWorker {}

#[tonic::async_trait]
impl EdgeWorker for MyEdgeWorker {
    type StreamPlcDataStream = ReceiverStream<Result<SensorData, Status>>;

    async fn stream_plc_data(
        &self,
        request: Request<ReadCommand>,
    ) -> Result<Response<Self::StreamPlcDataStream>, Status> {
        // 1. Go'dan gelen paketi açıyoruz
        let cmd = request.into_inner();
        
        // 2. Gelen verileri değişkenlere alıyoruz (YENİ EKLENEN node_address dahil)
        let device_id = cmd.device_id.clone();
        let protocol = cmd.protocol.clone();
        let ip_address = cmd.ip_address.clone();
        let node_address = cmd.node_address.clone(); // 🎯 İŞTE BURADA!
        let poll_rate = cmd.poll_rate_ms as u64;

        // 3. Ekrana havalı bir log basıyoruz
        println!(
            "🚀 Go'dan Emir Geldi -> Cihaz: {} | Protokol: {} | IP: {} | Adres: {} | Hız: {}ms",
            device_id, protocol, ip_address, node_address, poll_rate
        );

        // Go'ya veri akıtmak için bir kanal (channel) oluşturuyoruz
        let (tx, rx) = tokio::sync::mpsc::channel(100);

        // Arka planda donanımı okuyacak asenkron işçi (worker) başlatıyoruz
        tokio::spawn(async move {
            let mut ticker = interval(Duration::from_millis(poll_rate));
            let mut dummy_value = 25.0; // Simüle edilmiş başlangıç sıcaklığı

            loop {
                ticker.tick().await;

                // TODO: İleride buraya gerçek S7 / Modbus okuma kodu gelecek!
                // O zaman "node_address" değişkenini (Örn: DB1.DBD10) kullanacağız.
                dummy_value += 0.5; 
                if dummy_value > 80.0 { dummy_value = 25.0; }

                let data = SensorData {
                    device_id: device_id.clone(),
                    value: dummy_value,
                    timestamp: Utc::now().to_rfc3339(),
                    quality: "GOOD".to_string(),
                };

                // 🎯 SİSTEMİN KALBİ: Veriyi Go'ya gönder. 
                // Eğer Go'da "Sil" butonuna basıldıysa (cancel çağrıldıysa) bu send işlemi HATA verir.
                if tx.send(Ok(data)).await.is_err() {
                    println!("🛑 {} için bağlantı koptu (Silindi), işçi durduruluyor.", device_id);
                    break; // Döngüyü kır ve kaynakları (RAM/CPU) serbest bırak!
                }
            }
        });

        Ok(Response::new(ReceiverStream::new(rx)))
    }
}


#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = env::args().collect();
    let port = if args.len() > 1 { &args[1] } else { "50051" };
    
    let addr_str = format!("127.0.0.1:{}", port);
    let addr = addr_str.parse()?;
    
    // 🎯 YENİ: Ajanın kimliği (Örn: agent-50051)
    let agent_id = format!("agent-{}", port);
    let agent_url = addr_str.clone();

    // 🎯 YENİ: Arka planda Go'ya her 5 saniyede bir Heartbeat atan görev
    tokio::spawn(async move {
        let client = reqwest::Client::new();
        let manager_url = "http://127.0.0.1:8080/api/agents/heartbeat";
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(5));

        loop {
            interval.tick().await;
            let payload = serde_json::json!({
                "id": agent_id,
                "url": agent_url
            });

            // Go'ya "Ben Hayattayım" de
            match client.post(manager_url).json(&payload).send().await {
                Ok(_) => println!("💓 Heartbeat gönderildi: {}", agent_id),
                Err(_) => println!("⚠️ Go Manager'a ulaşılamıyor! (Heartbeat başarısız)"),
            }
        }
    });

    let worker = MyEdgeWorker::default();
    println!("⚙️ Rust OT Ajanı çalışıyor ve dinliyor: {}", addr);

    Server::builder()
        .add_service(EdgeWorkerServer::new(worker))
        .serve(addr)
        .await?;

    Ok(())
}

