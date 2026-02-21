import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Activity, PlusCircle, Trash2, Server, Cpu } from 'lucide-react';

const App = () => {
  const [devices, setDevices] = useState([]);
  const [agents, setAgents] = useState([]); // 🎯 YENİ: Ajanların tutulduğu state
  const [formData, setFormData] = useState({
    id: '',
    protocol: 'S7',
    ip_address: '',
    poll_rate_ms: 1000,
    node_address: '',
    agent_url: '' // 🎯 YENİ: Cihazın atanacağı ajan
  });

  // --- VERİ ÇEKME İŞLEMLERİ ---

  const fetchDevices = async () => {
    try {
      const response = await axios.get('http://localhost:8080/api/devices');
      setDevices(response.data || []);
    } catch (error) {
      console.error("Cihazlar çekilirken hata oluştu:", error);
    }
  };

  const fetchAgents = async () => {
    try {
      const response = await axios.get('http://localhost:8080/api/agents');
      setAgents(response.data || []);
    } catch (error) {
      console.error("Ajanlar çekilirken hata oluştu:", error);
    }
  };

  // Sayfa yüklendiğinde ve her 5 saniyede bir verileri güncelle
  useEffect(() => {
    fetchDevices();
    fetchAgents();
    
    // 🎯 YENİ: Her 5 saniyede bir ajanların canlı durumunu (Heartbeat) kontrol et
    const interval = setInterval(() => {
      fetchAgents();
    }, 5000);
    
    return () => clearInterval(interval);
  }, []);

  // --- FORM VE BUTON İŞLEMLERİ ---

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'poll_rate_ms' ? parseInt(value) || 0 : value
    }));
  };

  const handleAddDevice = async (e) => {
    e.preventDefault();
    try {
      await axios.post('http://localhost:8080/api/devices', formData);
      fetchDevices();
      // Formu temizle ama protocol ve poll_rate varsayılan kalsın
      setFormData({ 
        id: '', protocol: 'S7', ip_address: '', poll_rate_ms: 1000, node_address: '', agent_url: '' 
      });
    } catch (error) {
      alert("Cihaz eklenirken bir hata oluştu!");
      console.error(error);
    }
  };

  const handleDeleteDevice = async (id) => {
    try {
      await axios.delete(`http://localhost:8080/api/devices?id=${id}`);
      fetchDevices();
    } catch (error) {
      console.error("Cihaz silinirken hata oluştu:", error);
    }
  };

  // --- ARAYÜZ (RENDER) ---

  return (
    <div className="min-h-screen bg-gray-50 p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        
        {/* BAŞLIK */}
        <div className="flex items-center gap-3 mb-8">
          <Activity className="w-8 h-8 text-blue-600" />
          <h1 className="text-3xl font-bold text-gray-800">Endüstriyel Edge Yöneticisi</h1>
        </div>

        {/* 🎯 YENİ: CANLI AJAN DURUM PANELİ */}
        <div className="mb-8 bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex items-center overflow-x-auto">
          <div className="flex items-center gap-2 mr-6 text-sm font-bold text-gray-700 whitespace-nowrap">
            <Server className="w-5 h-5 text-gray-500" /> Ağdaki OT Ajanları:
          </div>
          
          <div className="flex gap-4">
            {agents.length === 0 ? (
              <span className="text-sm text-gray-400 italic">Ağda dinleyen ajan bulunamadı...</span>
            ) : (
              agents.map(agent => (
                <div 
                  key={agent.id} 
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors duration-300 ${
                    agent.status === 'online' 
                      ? 'bg-green-50 border-green-200 text-green-800' 
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  <div className={`w-3 h-3 rounded-full ${agent.status === 'online' ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                  <Cpu className="w-4 h-4" />
                  <span className="text-sm font-bold">{agent.id}</span>
                  <span className="text-xs opacity-70">({agent.url})</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* CİHAZ EKLEME FORMU */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 h-fit">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-blue-500" /> Yeni Cihaz Ekle
            </h2>
            <form onSubmit={handleAddDevice} className="space-y-4">
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Cihaz ID</label>
                <input type="text" name="id" required placeholder="Örn: S7_Kaynak_1" value={formData.id} onChange={handleInputChange} className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Protokol</label>
                  <select name="protocol" value={formData.protocol} onChange={handleInputChange} className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500">
                    <option value="S7">Siemens S7</option>
                    <option value="ModbusTCP">Modbus TCP</option>
                    <option value="OPCUA">OPC UA</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hız (ms)</label>
                  <input type="number" name="poll_rate_ms" required min="100" value={formData.poll_rate_ms} onChange={handleInputChange} className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">IP Adresi</label>
                <input type="text" name="ip_address" required placeholder="192.168.0.10" value={formData.ip_address} onChange={handleInputChange} className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Okunacak Adres</label>
                <input type="text" name="node_address" required placeholder="Örn: DB1.DBD10 veya 40001" value={formData.node_address} onChange={handleInputChange} className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500" />
              </div>

              {/* 🎯 YENİ: AJAN SEÇİM DROPDOWN'U */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Hedef OT Ajanı</label>
                <select 
                  name="agent_url" 
                  required 
                  value={formData.agent_url} 
                  onChange={handleInputChange} 
                  className="w-full border border-gray-300 rounded-lg p-2 outline-none focus:border-blue-500 bg-blue-50"
                >
                  <option value="">-- Çevrimiçi Bir Ajan Seçin --</option>
                  {agents.filter(a => a.status === 'online').map(agent => (
                    <option key={agent.id} value={agent.url}>
                      {agent.id} ({agent.url})
                    </option>
                  ))}
                </select>
                {agents.filter(a => a.status === 'online').length === 0 && (
                  <p className="text-xs text-red-500 mt-1">Lütfen önce bir Rust ajanı çalıştırın.</p>
                )}
              </div>

              <button 
                type="submit" 
                disabled={agents.filter(a => a.status === 'online').length === 0}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-semibold py-2.5 rounded-lg transition-colors mt-4"
              >
                Cihazı Başlat
              </button>
            </form>
          </div>

          {/* AKTİF CİHAZLAR LİSTESİ */}
          <div className="lg:col-span-2 bg-white p-6 rounded-xl shadow-sm border border-gray-200">
            <h2 className="text-xl font-semibold mb-4">Aktif Veri Akışları (Data Streams)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-gray-600 text-sm border-b border-gray-200">
                    <th className="p-3 font-medium">Cihaz ID</th>
                    <th className="p-3 font-medium">Protokol</th>
                    <th className="p-3 font-medium">IP & Adres</th>
                    <th className="p-3 font-medium">OT Ajanı</th>
                    <th className="p-3 font-medium">Hız</th>
                    <th className="p-3 font-medium text-center">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="p-6 text-center text-gray-500">
                        Henüz veri okunan cihaz yok.
                      </td>
                    </tr>
                  ) : (
                    devices.map(dev => (
                      <tr key={dev.id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="p-3 font-medium text-gray-800">{dev.id}</td>
                        <td className="p-3">
                          <span className="bg-blue-100 text-blue-800 text-xs px-2 py-1 rounded-md font-semibold">
                            {dev.protocol}
                          </span>
                        </td>
                        <td className="p-3 text-sm text-gray-600">
                          <div>{dev.ip_address}</div>
                          <div className="text-xs text-gray-400 font-mono mt-0.5">{dev.node_address}</div>
                        </td>
                        <td className="p-3 text-sm text-gray-600 font-mono">
                          {dev.agent_url}
                        </td>
                        <td className="p-3 text-sm text-gray-600">{dev.poll_rate_ms}ms</td>
                        <td className="p-3 text-center">
                          <button 
                            onClick={() => handleDeleteDevice(dev.id)}
                            className="text-red-500 hover:text-red-700 hover:bg-red-50 p-2 rounded-lg transition-colors"
                            title="Durdur ve Sil"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          
        </div>
      </div>
    </div>
  );
};

export default App;
