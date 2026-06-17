/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Users, 
  Car, 
  Sliders, 
  AlertTriangle, 
  Check, 
  Clipboard,
  Layers,
  Sparkles,
  ArrowRight,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { FSInput, FSResult, LocalityType, ProjectType } from '../types';
import { calculateFS, findOptimalTowerFloors, checkConflicts } from '../utils/qcvn';
import { TEMPLATES } from '../utils/templates';
import { AutoCharting } from './AutoCharting';
import { ConflictCheckPanel } from './ConflictCheckPanel';

interface ABTestingWorkspaceProps {
  onBackToSingle: () => void;
  globalLandArea: number;
  onGlobalLandAreaChange: (val: number) => void;
}

export default function ABTestingWorkspace({ 
  onBackToSingle,
  globalLandArea,
  onGlobalLandAreaChange
}: ABTestingWorkspaceProps) {
  const [unitPrice, setUnitPrice] = useState<number>(60); // Million VND per m² (default 60M)

  // Scenario A State: Maximizing NSA with smaller units (60m²)
  const [inputA, setInputA] = useState<FSInput>({
    ...TEMPLATES[0].input,
    landArea: globalLandArea,
    projectName: "Phương án A (Tối ưu hóa bán)",
    avgApartmentArea: 60,
    efficiencyRate: 85,
    towerFloors: 30,
    towerDensityProposed: 42
  });

  // Scenario B State: Reduced infrastructure loads with larger units (110m²)
  const [inputB, setInputB] = useState<FSInput>({
    ...TEMPLATES[0].input,
    landArea: globalLandArea,
    projectName: "Phương án B (Giảm tải hạ tầng)",
    avgApartmentArea: 110,
    efficiencyRate: 75,
    towerFloors: 25,
    towerDensityProposed: 32
  });

  const [resultA, setResultA] = useState<FSResult>(calculateFS(inputA));
  const [resultB, setResultB] = useState<FSResult>(calculateFS(inputB));

  // Sync from parent globalLandArea to child inputA and inputB
  useEffect(() => {
    if (globalLandArea) {
      setInputA(prev => {
        if (prev.landArea !== globalLandArea) {
          return { ...prev, landArea: globalLandArea };
        }
        return prev;
      });
      setInputB(prev => {
        if (prev.landArea !== globalLandArea) {
          return { ...prev, landArea: globalLandArea };
        }
        return prev;
      });
    }
  }, [globalLandArea]);

  useEffect(() => {
    setResultA(calculateFS(inputA));
  }, [inputA]);

  useEffect(() => {
    setResultB(calculateFS(inputB));
  }, [inputB]);

  const handleInputChangeA = (field: keyof FSInput, value: any) => {
    setInputA(prev => ({ ...prev, [field]: value }));
  };

  const handleInputChangeB = (field: keyof FSInput, value: any) => {
    setInputB(prev => ({ ...prev, [field]: value }));
  };

  // Sync shared plot parameters
  const syncSharedField = (field: 'landArea' | 'projectType' | 'locality' | 'basementDensity' | 'maxPopulationCap', value: any) => {
    setInputA(prev => ({ ...prev, [field]: value }));
    setInputB(prev => ({ ...prev, [field]: value }));
    if (field === 'landArea') {
      onGlobalLandAreaChange(value);
    }
  };

  // Calculations for deltas
  const popDelta = resultA.totalPopulation - resultB.totalPopulation;
  const eduDelta = resultA.requiredEduLand - resultB.requiredEduLand;
  const govDelta = resultA.requiredGovLand - resultB.requiredGovLand;
  const greenDelta = resultA.requiredGreenLand - resultB.requiredGreenLand;
  const basementDelta = resultA.recommendedBasementFloors - resultB.recommendedBasementFloors;
  const nsaDelta = resultA.residentialNSA - resultB.residentialNSA;

  // Revenue computations (Million VND in Billion VND format)
  const revA = (resultA.residentialNSA * unitPrice) / 1000;
  const revB = (resultB.residentialNSA * unitPrice) / 1000;
  const revDelta = revA - revB;

  // Calculat suggested optimal floors count based on max FAR 13.0
  const optimalFloorsA = findOptimalTowerFloors(inputA, 13.0);
  const optimalFloorsB = findOptimalTowerFloors(inputB, 13.0);

  return (
    <div className="flex-1 w-full flex flex-col bg-[#f1f3f5] gap-0 animate-fade-in font-sans">
      
      {/* SECTOR SWITCHER & CONTROLLER BAR */}
      <div className="bg-white border-b border-[#dee2e6] px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] bg-[#339af0] text-white font-mono font-bold px-2 py-0.5 rounded border border-[#228be6]">A/B TESTING MODE</span>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#1a1a1a]">So Sánh Kịch Bản Concept Song Song</h2>
          </div>
          <p className="text-[11px] text-[#6c757d] uppercase tracking-wide">
            Xem sự dịch chuyển real-time của hiệu quả thương mại và áp lực quá tải hạ tầng đô thị
          </p>
        </div>
        <button
          onClick={onBackToSingle}
          className="bg-white text-[#1a1a1a] hover:bg-[#f8f9fa] border border-[#dee2e6] px-4 py-2 text-xs uppercase tracking-wider font-extrabold transition-all shrink-0 flex items-center gap-1"
        >
          ← Trở lại Thẩm định độc lập
        </button>
      </div>

      {/* REVENUE ESTIMATOR CONTROL MODULE */}
      <div className="bg-[#fff9db] border-b border-[#e9ecef] px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-extrabold text-xs uppercase text-[#856404] tracking-wide flex items-center gap-1.5 font-sans">
            <Sparkles className="w-4 h-4 text-[#fab005]" />
            Giả định đơn giá kinh doanh căn hộ thương phẩm (Triệu VNĐ/m²)
          </h3>
          <p className="text-[11px] text-[#856404] leading-relaxed">
            Nhập đơn giá bán thông thủy trung bình để theo dõi trực quan chênh lệch doanh thu và hiệu quả tài chính.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[10px] font-bold text-[#6c757d] uppercase font-sans">Giá bán bình quân:</span>
          <input 
            type="range"
            min="20" max="150" step="5"
            className="accent-[#fab005] w-36 sm:w-48 h-1.5 bg-[#dee2e6] rounded cursor-pointer"
            value={unitPrice}
            onChange={(e) => setUnitPrice(parseInt(e.target.value))}
          />
          <span className="font-mono text-sm font-extrabold text-white bg-[#fab005] px-3 py-1.5 border border-[#fab005] tracking-tight">
            {unitPrice} Triệu VND / m² 
          </span>
        </div>
      </div>

      {/* COMPARISON BENTO BOARD */}
      <div className="bg-[#1a1a1a] text-white p-6 border-b border-[#343a40]">
        <div className="max-w-full mx-auto space-y-4 lg:px-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#343a40]">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[#868e96] flex items-center gap-2 font-mono">
              <TrendingUp className="w-4 h-4 text-[#339af0]" />
              CHI TIẾT CHÊNH LỆCH VÀ PHÂN TÍCH ĐÁNH GIÁ ĐÔ THỊ
            </h3>
            <span className="text-[10px] bg-[#343a40] text-slate-300 font-mono px-2 py-0.5 border border-[#495057]">
              PL: {inputA.locality.toUpperCase()} | S: {inputA.landArea.toLocaleString()} m²
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            
            {/* CARD 1: REVENUE AND SELLABLE AREA */}
            <div className="bg-[#212529] p-4 border border-[#343a40] flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-[#868e96] uppercase font-bold tracking-wider font-mono">LỢI THẾ TÀI CHÍNH</span>
                <h4 className="text-xs font-bold text-white uppercase mt-1">Doanh thu & NSA căn khối ở</h4>
              </div>
              <div className="my-3 space-y-1.5">
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Concept A (Tối đa):</span>
                  <span className="font-mono font-bold text-[#40c057]">{revA.toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ</span>
                </div>
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Concept B (Giảm tải):</span>
                  <span className="font-mono font-bold text-[#adb5bd]">{revB.toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ</span>
                </div>
              </div>
              <div className="pt-2.5 border-t border-[#343a40]">
                <div className="text-[11px] text-[#40c057] font-bold">
                  A vượt trội: <span className="font-mono text-xs font-extrabold">+{(revDelta).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ VNĐ</span>
                </div>
                <span className="text-[9px] text-[#868e96] font-mono block mt-0.5">S chênh lệch: +{Math.round(nsaDelta).toLocaleString()} m² NSA</span>
              </div>
            </div>

            {/* CARD 2: POPULATION FORCE */}
            <div className="bg-[#212529] p-4 border border-[#343a40] flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-[#868e96] uppercase font-bold tracking-wider font-mono">DÂN SỐ ĐÔ THỊ</span>
                <h4 className="text-xs font-bold text-white uppercase mt-1">Ước tính Tổng Dân Số</h4>
              </div>
              <div className="my-3 space-y-1.5">
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Concept A (Dày):</span>
                  <span className="font-mono font-bold text-[#ff8787]">{resultA.totalPopulation.toLocaleString()} người</span>
                </div>
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Concept B (Giảm):</span>
                  <span className="font-mono font-bold text-[#40c057]">{resultB.totalPopulation.toLocaleString()} người</span>
                </div>
              </div>
              <div className="pt-2.5 border-t border-[#343a40]">
                <div className="text-[11px] text-[#ff8787] font-bold">
                  A gánh thêm: <span className="font-mono text-xs font-extrabold">+{popDelta.toLocaleString()} người</span>
                </div>
                <span className="text-[9px] text-[#868e96] font-mono block mt-0.5">Tăng áp lực: +{Math.round((resultA.totalPopulation / (resultB.totalPopulation || 1) - 1) * 100)}% mật độ d.số</span>
              </div>
            </div>

            {/* CARD 3: EDUCATIONAL AND GREENERY DEFICIT */}
            <div className="bg-[#212529] p-4 border border-[#343a40] flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-[#868e96] uppercase font-bold tracking-wider font-mono">HẠ TẦNG XÃ HỘI & MẢNG XANH</span>
                <h4 className="text-xs font-bold text-white uppercase mt-1">Đất trường học & Cây xanh</h4>
              </div>
              <div className="my-3 space-y-1.5 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-[#868e96]">S học đường A:</span>
                  <span className="font-mono text-[#ff8787] font-extrabold">{Math.round(resultA.requiredEduLand).toLocaleString()} m²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#868e96]">S học đường B:</span>
                  <span className="font-mono text-[#40c057] font-extrabold">{Math.round(resultB.requiredEduLand).toLocaleString()} m²</span>
                </div>
                <div className="flex justify-between border-t border-[#343a40] pt-1">
                  <span className="text-[#868e96]">S mảng xanh A:</span>
                  <span className="font-mono text-[#ff8787] font-extrabold">{Math.round(resultA.requiredGreenLand).toLocaleString()} m²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#868e96]">S mảng xanh B:</span>
                  <span className="font-mono text-[#40c057] font-extrabold">{Math.round(resultB.requiredGreenLand).toLocaleString()} m²</span>
                </div>
              </div>
              <div className="pt-2.5 border-t border-[#343a40]">
                <div className="text-[11px] text-[#ff8787] font-bold truncate">
                  Đất trường học A cần: <span className="font-mono text-xs font-extrabold">+{Math.round(eduDelta).toLocaleString()} m²</span>
                </div>
                <span className="text-[9px] text-[#ffd43b] font-mono block mt-0.5">Đất cây xanh A cần: +{Math.round(greenDelta).toLocaleString()} m²</span>
                <span className="text-[9px] text-[#868e96] font-mono block mt-0.5">Đất y tế A cần: +{Math.round(govDelta).toLocaleString()} m²</span>
              </div>
            </div>

            {/* CARD 4: BASEMENTS REQUIRED */}
            <div className="bg-[#212529] p-4 border border-[#343a40] flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-[#868e96] uppercase font-bold tracking-wider font-mono">HẦM XE & CHI PHÍ NGẦM</span>
                <h4 className="text-xs font-bold text-white uppercase mt-1">Số tầng hầm cần đào</h4>
              </div>
              <div className="my-3 space-y-1.5">
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Yêu cầu A:</span>
                  <span className="font-mono font-bold text-white">{resultA.recommendedBasementFloors} tầng hầm</span>
                </div>
                <div className="flex justify-between items-baseline text-xs">
                  <span className="text-[#868e96]">Yêu cầu B:</span>
                  <span className="font-mono font-bold text-[#40c057]">{resultB.recommendedBasementFloors} tầng hầm</span>
                </div>
              </div>
              <div className="pt-2.5 border-t border-[#343a40]">
                <div className="text-[11px] text-[#ff8787] font-bold">
                  A đào thêm: <span className="font-mono text-xs font-extrabold">+{basementDelta} tầng hầm</span>
                </div>
                <span className="text-[9px] text-[#ffd43b] font-mono block mt-0.5">S hầm xe A rộng hơn: +{Math.round(resultA.totalParkingAreaBasement - resultB.totalParkingAreaBasement).toLocaleString()} m²</span>
              </div>
            </div>

          </div>

          {/* DYNAMIC TEXT ARCHITECTURE ASSESSMENT */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="bg-[#2b2f35] border-l-4 border-[#c92a2a] p-3 text-xs leading-relaxed text-[#f1f3f5]">
              <strong className="text-[#ff8787] text-[11px] uppercase tracking-wider block mb-1">⚠️ Nguy cơ quá tải quy hoạch của Option A:</strong>
              Do sử dụng căn hộ diện tích nhỏ 1-2PN ({inputA.avgApartmentArea}m²), mật độ tháp và hiệu suất cao giúp thu lời kịch trần (~{revA.toLocaleString(undefined, {maximumFractionDigits: 1})} tỷ).
              Tuy nhiên kịch bản này gây áp lực nghiêm trọng lên hạ tầng xã hội: <strong>Dân số lên tới {resultA.totalPopulation.toLocaleString()} người</strong>, thiếu hụt diện tích trường học trầm trọng lên đến <strong>{Math.round(resultA.requiredEduLand).toLocaleString()} m²</strong> và quỹ đất cây xanh công cộng đơn vị ở lên tới <strong>{Math.round(resultA.requiredGreenLand).toLocaleString()} m²</strong>.
              Hầm xe phình rộng buộc phải đào <strong>{resultA.recommendedBasementFloors} hầm</strong>, gánh chịu rủi ro sụt lún công trình lân cận, chi phí móng ngầm gấp rưỡi và thời hạn cấp phép kịch khung.
            </div>
            <div className="bg-[#2b2f35] border-l-4 border-[#2b8a3e] p-3 text-xs leading-relaxed text-[#f1f3f5]">
              <strong className="text-[#40c057] text-[11px] uppercase tracking-wider block mb-1">🌲 Giải pháp an toàn quy hoạch của Option B:</strong>
              Bằng việc "Hack" dân số (điều chỉnh căn hộ lên {inputB.avgApartmentArea}m²), bạn kéo sập áp lực hạ tầng: <strong>Dân số chỉ còn {resultB.totalPopulation.toLocaleString()} người</strong>.
              Nhu cầu đất giáo dục giảm đi {Math.round(eduDelta).toLocaleString()} m² và mảng xanh giảm đi <strong>{Math.round(greenDelta).toLocaleString()} m²</strong>, số tầng hầm cần đào thông thoáng giảm về <strong>{resultB.recommendedBasementFloors} hầm</strong>.
              Hố móng cạn giúp tiết kiệm hàng trăm tỷ chi phí xây dựng ngầm, hạn chế rủi ro pháp lý quy hoạch, dễ được Sở Quy hoạch Kiến trúc thông qua quy hoạch tổng mặt bằng, dù doanh thu sụt giảm tương đối.
            </div>
          </div>
        </div>
      </div>

      {/* DETAILED INTERACTIVE EDITORS */}
      <div className="flex-1 w-full max-w-7xl mx-auto flex flex-col gap-6 p-6 bg-slate-50 animate-fade-in">
        
        {/* MASTER PARALLEL SYNC FRAME FOR LEGAL PARAMS */}
        <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-5 text-sm">
          <h4 className="font-sans font-extrabold uppercase text-slate-800 text-[10.5px] tracking-wider pb-2 border-b border-slate-100 flex items-center gap-1.5 mb-3 text-center md:text-left">
            <span>⚙️ ĐẤT ĐAI & VỊ TRÍ PHÁP LÝ (Thống nhất cho cả A & B)</span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="flex flex-col bg-slate-50 p-3 border border-slate-200/60 rounded-lg">
              <label className="text-[9.5px] uppercase font-bold text-slate-500 mb-1">Diện tích đất khu đất (m²)</label>
              <input 
                type="number"
                min="500" max="1000000"
                className="bg-white border border-slate-200 rounded-md px-3 py-1.5 text-xs font-bold text-slate-800 font-mono tracking-wider text-center"
                value={inputA.landArea}
                onChange={(e) => syncSharedField('landArea', Math.max(500, parseInt(e.target.value) || 0))}
              />
            </div>
            <div className="flex flex-col bg-slate-50 p-3 border border-slate-200/60 rounded-lg">
              <label className="text-[9.5px] uppercase font-bold text-slate-500 mb-1">Thể loại dự án</label>
              <select 
                className="bg-white border border-slate-200 rounded-md px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
                value={inputA.projectType}
                onChange={(e) => syncSharedField('projectType', e.target.value as ProjectType)}
              >
                <option value="chung_cu">Chung cư thuần ở</option>
                <option value="hon_hop">Dự án hỗn hợp/T.mại</option>
              </select>
            </div>
            <div className="flex flex-col bg-slate-50 p-3 border border-slate-200/60 rounded-lg">
              <label className="text-[9.5px] uppercase font-bold text-slate-500 mb-1">Bộ chỉ chuẩn Quy hoạch</label>
              <select 
                className="bg-white border border-slate-200 rounded-md px-3 py-1 text-xs font-bold text-slate-800 cursor-pointer"
                value={inputA.locality}
                onChange={(e) => syncSharedField('locality', e.target.value as LocalityType)}
              >
                <option value="qcvn">Quy chuẩn BXD QCVN 01</option>
                <option value="tphcm">Hồ Chí Minh (QĐ 32)</option>
                <option value="dong_nai">Đồng Nai (QĐ 09)</option>
              </select>
            </div>
            <div className="flex flex-col bg-slate-50 p-3 border border-slate-200/60 rounded-lg">
              <label className="text-[9.5px] uppercase font-bold text-slate-500 mb-1">Hệ số phủ hầm tối đa (%)</label>
              <input 
                type="number"
                min="50" max="100"
                className="bg-white border border-slate-200 rounded-md px-3 py-1.5 text-xs font-bold text-slate-800 font-mono text-center"
                value={inputA.basementDensity}
                onChange={(e) => syncSharedField('basementDensity', Math.min(100, Math.max(10, parseInt(e.target.value) || 0)))}
              />
            </div>
          </div>

          <div className="mt-4 bg-slate-50 p-3.5 border border-slate-200 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex-1">
              <div className="flex justify-between items-center mb-1">
                <label className="text-[10px] uppercase font-bold text-slate-600 tracking-wider">Hạn ngạch giới hạn dân số đỏ (người)</label>
                <span className="font-mono text-xs font-bold text-[#0056b3] bg-white px-2 py-0.5 border border-slate-200">
                  {(inputA.maxPopulationCap || Math.round(inputA.landArea * 0.4)).toLocaleString()} người
                </span>
              </div>
              <input 
                type="range"
                min="200"
                max={Math.max(10000, Math.round(inputA.landArea * 1.5))}
                step="50"
                className="w-full accent-sky-600 h-1.5 bg-slate-200 rounded cursor-pointer"
                value={inputA.maxPopulationCap || Math.round(inputA.landArea * 0.4)}
                onChange={(e) => syncSharedField('maxPopulationCap', parseInt(e.target.value))}
              />
            </div>
            <span className="text-[9.5px] text-slate-500 max-w-sm leading-relaxed font-sans font-medium">
              💡 Hãy kéo thanh thước đo dân số đỏ để kiểm thẩm tra đồng thời mức độ quá tải hạ tầng đô thị cho cả hai phương án tuyển chọn A và B.
            </span>
          </div>
        </div>

        {/* SIDE BY SIDE PANELS GRAPHICS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full items-start">
          
          {/* OPTION A PANEL */}
          <div className="bg-white p-6 flex flex-col gap-6 rounded-xl border border-slate-200 shadow-sm lg:max-h-[calc(100vh-240px)] lg:overflow-y-auto pr-2 custom-scrollbar">
          <div className="flex items-center justify-between pb-3 border-b border-[#dee2e6]">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#1a1a1a] text-white flex items-center justify-center font-bold text-xs select-none">A</span>
              <h3 className="font-extrabold text-[#1a1a1a] text-sm uppercase tracking-wide">Cấu hình Option A (Tối đa hóa doanh thu)</h3>
            </div>
            <span className="text-[10px] bg-red-100 text-[#c92a2a] px-2 py-0.5 font-bold uppercase border border-red-200">Kịch trần NSA</span>
          </div>

          <div className="space-y-4 bg-[#f8f9fa] p-4 border border-[#dee2e6]">
            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#6c757d] mb-1">Tên kịch bản A</label>
              <input 
                type="text"
                className="bg-white border border-[#dee2e6] px-3 py-2 text-xs font-bold text-[#1a1a1a]"
                value={inputA.projectName}
                onChange={(e) => handleInputChangeA('projectName', e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pb-2 border-b border-dashed border-[#dee2e6]">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-bold text-[#6c757d] uppercase">S căn hộ TB A</label>
                  <span className="text-[11px] font-bold text-[#d9480f]">{inputA.avgApartmentArea}m²</span>
                </div>
                <input 
                  type="range"
                  min="40" max="150" step="1"
                  className="w-full accent-[#d9480f] h-1.5 bg-[#dee2e6] cursor-pointer"
                  value={inputA.avgApartmentArea}
                  onChange={(e) => handleInputChangeA('avgApartmentArea', parseInt(e.target.value))}
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-bold text-[#6c757d] uppercase">H.Suất sàn A (%)</label>
                  <span className="text-[11px] font-bold text-[#0056b3]">{inputA.efficiencyRate}%</span>
                </div>
                <input 
                  type="range"
                  min="65" max="90" step="1"
                  className="w-full accent-[#0056b3] h-1.5 bg-[#dee2e6] cursor-pointer"
                  value={inputA.efficiencyRate}
                  onChange={(e) => handleInputChangeA('efficiencyRate', parseInt(e.target.value))}
                />
              </div>
            </div>

            {/* HEIGHT & DENSITY CONTROLLERS A */}
            <div className="space-y-3 pt-1">
              <span className="text-[10px] font-bold text-[#495057] uppercase tracking-wider block">1. Chỉ tiêu tháp (Tower A)</span>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Tầng tháp</span>
                  <input 
                    type="number"
                    min="1" max="60"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.towerFloors}
                    onChange={(e) => handleInputChangeA('towerFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Chiều cao tầng</span>
                  <input 
                    type="number"
                    step="0.1" min="2.8" max="4.5"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.towerFloorHeight}
                    onChange={(e) => handleInputChangeA('towerFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#c92a2a] uppercase mb-1 font-bold">Mật độ (%)</span>
                  <input 
                    type="number"
                    min="1" max="100"
                    className="bg-white border border-red-300 text-[#c92a2a] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.towerDensityProposed}
                    onChange={(e) => handleInputChangeA('towerDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>

              {/* TỰ ĐỘNG GỢI Ý TẦNG THÁP THEO HỆ SỐ FAR TỐI ĐA 13.0 */}
              <div className="bg-[#e7f5ff] border border-[#a5d8ff] p-2 text-[10px] text-[#0056b3] leading-relaxed rounded-xs flex items-center justify-between gap-1.5">
                <div>
                  💡 Tối ưu (FAR ≤ 13.0): <strong className="font-mono text-[11px] text-[#0957d0]">{optimalFloorsA} tầng</strong>
                </div>
                {inputA.towerFloors !== optimalFloorsA ? (
                  <button
                    type="button"
                    onClick={() => handleInputChangeA('towerFloors', optimalFloorsA)}
                    className="bg-[#0056b3] hover:bg-[#004085] text-white px-2 py-0.5 font-bold uppercase text-[8px] tracking-wide rounded-xs cursor-pointer transition-all"
                  >
                    Áp dụng
                  </button>
                ) : (
                  <span className="text-[#2b8a3e] font-extrabold uppercase text-[8px] bg-emerald-50 px-1 py-0.5 rounded-xs border border-emerald-200">
                    ✓ Đã tối ưu
                  </span>
                )}
              </div>

              {inputA.towerDensityProposed > resultA.interpolatedMaxDensity && (
                <div className="text-[10px] text-[#c92a2a] bg-red-50 p-2 border border-red-200 mt-1 leading-snug font-bold">
                  ⚠️ Vượt mật độ tháp QCVN {resultA.interpolatedMaxDensity}%!
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2.5 border-t border-dashed border-[#dee2e6]">
              <span className="text-[10px] font-bold text-[#495057] uppercase tracking-wider block">2. Chỉ tiêu khối đế (Podium A)</span>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Tầng đế</span>
                  <input 
                    type="number"
                    min="1" max="5"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.podiumFloors}
                    onChange={(e) => handleInputChangeA('podiumFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Chiều cao tầng</span>
                  <input 
                    type="number"
                    step="0.1" min="3" max="6"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.podiumFloorHeight}
                    onChange={(e) => handleInputChangeA('podiumFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Mật độ (%)</span>
                  <input 
                    type="number"
                    min="10" max="100"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputA.podiumDensityProposed}
                    onChange={(e) => handleInputChangeA('podiumDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>
            </div>

          </div>

          {/* SIDE-BY-SIDE INTERACTIVE SCHEMATIC RENDERING A */}
          <div className="bg-[#1a1a1a] p-4 relative overflow-hidden flex flex-col items-center justify-end min-h-[160px] border border-[#343a40]">
            <div className="absolute top-2 left-2 text-[9px] font-mono text-[#6c757d] tracking-wider uppercase select-none">MẶT ĐỨNG PHƯƠNG ÁN A SƠ HỌA</div>
            
            {/* TOWER */}
            <div 
              style={{ 
                width: `${Math.min(90, Math.max(25, inputA.towerDensityProposed * 1.5))}%`,
                height: `${Math.min(110, Math.max(25, inputA.towerFloors * 2))}px`,
                opacity: 0.95
              }}
              className="bg-[#339af0] border-t border-x border-[#339af0]/80 flex flex-col justify-center items-center text-[8px] font-bold text-white transition-all shadow-inner overflow-hidden relative"
            >
              <span>{inputA.towerFloors} Tầng Tháp ({inputA.towerDensityProposed}%)</span>
            </div>

            {/* PODIUM */}
            <div 
              style={{ 
                width: `${Math.min(95, Math.max(35, inputA.podiumDensityProposed * 1.5))}%`,
                height: `${Math.min(65, Math.max(15, inputA.podiumFloors * 6))}px`
              }}
              className="bg-[#0056b3] border-t border-x border-[#0056b3]/85 flex flex-col justify-center items-center text-[8px] font-bold text-white transition-all shadow-md relative z-10"
            >
              <span>{inputA.podiumFloors} Tầng Đế ({inputA.podiumDensityProposed}%)</span>
            </div>

            {/* GROUND LINE */}
            <div className="w-full h-0.5 bg-[#495057] z-20 relative" />

            {/* BASEMENT */}
            <div 
              style={{ 
                width: `${inputA.basementDensity}%`,
                height: `${Math.min(45, Math.max(15, resultA.recommendedBasementFloors * 12))}px`
              }}
              className="bg-[#343a40] border-b border-x border-[#495057] flex flex-col justify-center items-center text-[8px] text-[#ced4da] font-mono leading-tight py-1"
            >
              <div>Khuyên dùng: {resultA.recommendedBasementFloors} hầm ({inputA.basementDensity}%)</div>
              <div className="opacity-75">{Math.round(resultA.totalParkingAreaBasement).toLocaleString()} m²</div>
            </div>
          </div>

          {/* CHECK CONFLICTS & RED FLAGS A */}
          <div className="mt-2 text-left">
            <ConflictCheckPanel warnings={checkConflicts(inputA, resultA)} />
          </div>

          {/* OUTLIST A RESULTS */}
          <div className="border border-[#dee2e6] text-xs">
            <div className="bg-[#f1f3f5] p-2 border-b border-[#dee2e6] font-bold text-[10px] text-[#495057] uppercase text-center tracking-wide">
              Bảng Chỉ Tiêu Concept A quy đổi
            </div>
            <div className="divide-y divide-[#dee2e6] font-sans">
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Xây dựng GFA thô:</span>
                <span className="font-bold text-[#1a1a1a]">{Math.round(resultA.totalGFA).toLocaleString()} m²</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Thương phẩm (NSA):</span>
                <span className="font-extrabold text-[#2b8a3e]">{Math.round(resultA.residentialNSA).toLocaleString()} m²</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Số lượng căn hộ:</span>
                <span className="font-bold text-[#1a1a1a]">{resultA.totalApartments} căn</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Tổng dân số quy đổi:</span>
                <span className="font-bold text-[#c92a2a]">{resultA.totalPopulation.toLocaleString()} người</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Hầm xe thiết kế:</span>
                <span className="font-bold text-[#c92a2a]">{resultA.recommendedBasementFloors} tầng hầm</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Giá trị thương mại phát sinh:</span>
                <span className="font-extrabold text-[#2b8a3e]">~ {revA.toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ VND</span>
              </div>
            </div>
          </div>

          {/* AUTO CHARTING FOR OPTION A */}
          <div className="mt-2 border-t border-[#dee2e6] pt-1">
            <AutoCharting input={inputA} result={resultA} unitPrice={unitPrice} />
          </div>

        </div>

        {/* OPTION B PANEL */}
        <div className="bg-white p-6 flex flex-col gap-6 rounded-xl border border-slate-200 shadow-sm lg:max-h-[calc(100vh-240px)] lg:overflow-y-auto pr-2 custom-scrollbar">
          <div className="flex items-center justify-between pb-3 border-b border-[#dee2e6]">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#0056b3] text-white flex items-center justify-center font-bold text-xs select-none">B</span>
              <h3 className="font-extrabold text-[#2b8a3e] text-sm uppercase tracking-wide">Cấu hình Option B (Hạ tầng sinh thái)</h3>
            </div>
            <span className="text-[10px] bg-green-100 text-[#2b8a3e] px-2 py-0.5 font-bold uppercase border border-green-200">Giảm tải dân số</span>
          </div>

          <div className="space-y-4 bg-[#f8f9fa] p-4 border border-[#dee2e6]">
            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#6c757d] mb-1">Tên kịch bản B</label>
              <input 
                type="text"
                className="bg-white border border-[#dee2e6] px-3 py-2 text-xs font-bold text-[#1a1a1a]"
                value={inputB.projectName}
                onChange={(e) => handleInputChangeB('projectName', e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pb-2 border-b border-dashed border-[#dee2e6]">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-bold text-[#6c757d] uppercase">S căn hộ TB B</label>
                  <span className="text-[11px] font-bold text-[#2b8a3e]">{inputB.avgApartmentArea}m²</span>
                </div>
                <input 
                  type="range"
                  min="40" max="150" step="1"
                  className="w-full accent-[#2b8a3e] h-1.5 bg-[#dee2e6] cursor-pointer"
                  value={inputB.avgApartmentArea}
                  onChange={(e) => handleInputChangeB('avgApartmentArea', parseInt(e.target.value))}
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-bold text-[#6c757d] uppercase">H.Suất sàn B (%)</label>
                  <span className="text-[11px] font-bold text-[#0056b3]">{inputB.efficiencyRate}%</span>
                </div>
                <input 
                  type="range"
                  min="65" max="90" step="1"
                  className="w-full accent-[#0056b3] h-1.5 bg-[#dee2e6] cursor-pointer"
                  value={inputB.efficiencyRate}
                  onChange={(e) => handleInputChangeB('efficiencyRate', parseInt(e.target.value))}
                />
              </div>
            </div>

            {/* HEIGHT & DENSITY CONTROLLERS B */}
            <div className="space-y-3 pt-1">
              <span className="text-[10px] font-bold text-[#495057] uppercase tracking-wider block">1. Chỉ tiêu tháp (Tower B)</span>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Tầng tháp</span>
                  <input 
                    type="number"
                    min="1" max="60"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.towerFloors}
                    onChange={(e) => handleInputChangeB('towerFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Chiều cao tầng</span>
                  <input 
                    type="number"
                    step="0.1" min="2.8" max="4.5"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.towerFloorHeight}
                    onChange={(e) => handleInputChangeB('towerFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#2b8a3e] uppercase mb-1 font-bold">Mật độ (%)</span>
                  <input 
                    type="number"
                    min="1" max="100"
                    className="bg-white border border-green-300 text-[#2b8a3e] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.towerDensityProposed}
                    onChange={(e) => handleInputChangeB('towerDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>

              {/* TỰ ĐỘNG GỢI Ý TẦNG THÁP THEO HỆ SỐ FAR TỐI ĐA 13.0 */}
              <div className="bg-[#e7f5ff] border border-[#a5d8ff] p-2 text-[10px] text-[#0056b3] leading-relaxed rounded-xs flex items-center justify-between gap-1.5">
                <div>
                  💡 Tối ưu (FAR ≤ 13.0): <strong className="font-mono text-[11px] text-[#0957d0]">{optimalFloorsB} tầng</strong>
                </div>
                {inputB.towerFloors !== optimalFloorsB ? (
                  <button
                    type="button"
                    onClick={() => handleInputChangeB('towerFloors', optimalFloorsB)}
                    className="bg-[#0056b3] hover:bg-[#004085] text-white px-2 py-0.5 font-bold uppercase text-[8px] tracking-wide rounded-xs cursor-pointer transition-all"
                  >
                    Áp dụng
                  </button>
                ) : (
                  <span className="text-[#2b8a3e] font-extrabold uppercase text-[8px] bg-emerald-50 px-1 py-0.5 rounded-xs border border-emerald-200">
                    ✓ Đã tối ưu
                  </span>
                )}
              </div>

              {inputB.towerDensityProposed > resultB.interpolatedMaxDensity && (
                <div className="text-[10px] text-[#c92a2a] bg-red-50 p-2 border border-red-200 mt-1 leading-snug font-bold">
                  ⚠️ Vượt mật độ tháp QCVN {resultB.interpolatedMaxDensity}%!
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2.5 border-t border-dashed border-[#dee2e6]">
              <span className="text-[10px] font-bold text-[#495057] uppercase tracking-wider block">2. Chỉ tiêu khối đế (Podium B)</span>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Tầng đế</span>
                  <input 
                    type="number"
                    min="1" max="5"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.podiumFloors}
                    onChange={(e) => handleInputChangeB('podiumFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Chiều cao tầng</span>
                  <input 
                    type="number"
                    step="0.1" min="3" max="6"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.podiumFloorHeight}
                    onChange={(e) => handleInputChangeB('podiumFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[9px] text-[#6c757d] uppercase mb-1">Mật độ (%)</span>
                  <input 
                    type="number"
                    min="10" max="100"
                    className="bg-white border border-[#dee2e6] px-2 py-1 text-xs font-bold font-mono text-center"
                    value={inputB.podiumDensityProposed}
                    onChange={(e) => handleInputChangeB('podiumDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>
            </div>

          </div>

          {/* SIDE-BY-SIDE INTERACTIVE SCHEMATIC RENDERING B */}
          <div className="bg-[#1a1a1a] p-4 relative overflow-hidden flex flex-col items-center justify-end min-h-[160px] border border-[#343a40]">
            <div className="absolute top-2 left-2 text-[9px] font-mono text-[#6c757d] tracking-wider uppercase select-none">MẶT ĐỨNG PHƯƠNG ÁN B SƠ HỌA</div>
            
            {/* TOWER */}
            <div 
              style={{ 
                width: `${Math.min(90, Math.max(25, inputB.towerDensityProposed * 1.5))}%`,
                height: `${Math.min(110, Math.max(25, inputB.towerFloors * 2))}px`,
                opacity: 0.95
              }}
              className="bg-[#10893e] border-t border-x border-[#10893e]/80 flex flex-col justify-center items-center text-[8px] font-bold text-white transition-all shadow-inner overflow-hidden relative"
            >
              <span>{inputB.towerFloors} Tầng Tháp ({inputB.towerDensityProposed}%)</span>
            </div>

            {/* PODIUM */}
            <div 
              style={{ 
                width: `${Math.min(95, Math.max(35, inputB.podiumDensityProposed * 1.5))}%`,
                height: `${Math.min(65, Math.max(15, inputB.podiumFloors * 6))}px`
              }}
              className="bg-[#0056b3] border-t border-x border-[#0056b3]/85 flex flex-col justify-center items-center text-[8px] font-bold text-white transition-all shadow-md relative z-10"
            >
              <span>{inputB.podiumFloors} Tầng Đế ({inputB.podiumDensityProposed}%)</span>
            </div>

            {/* GROUND LINE */}
            <div className="w-full h-0.5 bg-[#495057] z-20 relative" />

            {/* BASEMENT */}
            <div 
              style={{ 
                width: `${inputB.basementDensity}%`,
                height: `${Math.min(45, Math.max(15, resultB.recommendedBasementFloors * 12))}px`
              }}
              className="bg-[#343a40] border-b border-x border-[#495057] flex flex-col justify-center items-center text-[8px] text-[#ced4da] font-mono leading-tight py-1"
            >
              <div>Khuyên dùng: {resultB.recommendedBasementFloors} hầm ({inputB.basementDensity}%)</div>
              <div className="opacity-75">{Math.round(resultB.totalParkingAreaBasement).toLocaleString()} m²</div>
            </div>
          </div>

          {/* CHECK CONFLICTS & RED FLAGS B */}
          <div className="mt-2 text-left">
            <ConflictCheckPanel warnings={checkConflicts(inputB, resultB)} />
          </div>

          {/* OUTLIST B RESULTS */}
          <div className="border border-[#dee2e6] text-xs">
            <div className="bg-[#f1f3f5] p-2 border-b border-[#dee2e6] font-bold text-[10px] text-[#495057] uppercase text-center tracking-wide">
              Bảng Chỉ Tiêu Concept B quy đổi
            </div>
            <div className="divide-y divide-[#dee2e6] font-sans">
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Xây dựng GFA thô:</span>
                <span className="font-bold text-[#1a1a1a]">{Math.round(resultB.totalGFA).toLocaleString()} m²</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Thương phẩm (NSA):</span>
                <span className="font-extrabold text-[#2b8a3e]">{Math.round(resultB.residentialNSA).toLocaleString()} m²</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Số lượng căn hộ:</span>
                <span className="font-bold text-[#1a1a1a]">{resultB.totalApartments} căn</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Tổng dân số quy đổi:</span>
                <span className="font-bold text-[#2b8a3e]">{resultB.totalPopulation.toLocaleString()} người</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Hầm xe thiết kế:</span>
                <span className="font-bold text-[#2b8a3e]">{resultB.recommendedBasementFloors} tầng hầm</span>
              </div>
              <div className="p-2 flex justify-between font-mono">
                <span className="text-[#6c757d]">Giá trị thương mại phát sinh:</span>
                <span className="font-extrabold text-[#2b8a3e]">~ {revB.toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ VND</span>
              </div>
            </div>
          </div>

          {/* AUTO CHARTING FOR OPTION B */}
          <div className="mt-2 border-t border-[#dee2e6] pt-1">
            <AutoCharting input={inputB} result={resultB} unitPrice={unitPrice} />
          </div>

        </div>

      </div>

    </div>

  </div>
);
}
