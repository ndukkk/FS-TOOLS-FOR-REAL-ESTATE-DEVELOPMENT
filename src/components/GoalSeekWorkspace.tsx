import React, { useState, useEffect, useMemo } from 'react';
import { 
  Sliders, 
  Building2, 
  HelpCircle, 
  ArrowRight, 
  Check, 
  AlertTriangle, 
  Blocks, 
  RefreshCw, 
  CheckCircle, 
  Info,
  Layers,
  Sparkles
} from 'lucide-react';
import { ProjectType, LocalityType } from '../types';
import { calculateQCVNDensity } from '../utils/qcvn';

interface GoalSeekWorkspaceProps {
  onApplyPreset: (params: {
    projectName: string;
    landArea: number;
    projectType: ProjectType;
    locality: LocalityType;
    podiumFloors: number;
    towerFloors: number;
    podiumDensityProposed: number;
    towerDensityProposed: number;
    efficiencyRate: number;
    avgApartmentArea: number;
    basementDensity: number;
  }) => void;
  initialLandArea?: number;
  initialProjectType?: ProjectType;
  initialLocality?: LocalityType;
  initialBasementDensity?: number;
}

export interface GoalSeekScenario {
  id: string;
  blocks: number;
  towerFloors: number;
  podiumFloors: number;
  towerDensityProps: number;
  maxTowerDensityLimit: number;
  footprintTotal: number;
  footprintPerBlock: number;
  totalGFA: number;
  residentialGFA: number;
  podiumGFA: number;
  residentialNSA: number;
  realApartments: number;
  far: number;
  isValid: boolean;
  totalHeight: number;
  
  // Static Parking requirements
  requiredCarArea: number;
  requiredMotorbikeArea: number;
  totalParkingAreaBasement: number;
  requiredBasementFloors: number;
  recommendedBasementFloors: number;

  // Infra demand
  requiredEduLand: number;
  requiredGreenLand: number;
  requiredGovLand: number;
  requiredCulturalLand: number;
  totalPopulation: number;
  
  feasibilityRating: 'easy' | 'medium' | 'hard';
  blockFeasibilityText: string;
}

export default function GoalSeekWorkspace({
  onApplyPreset,
  initialLandArea = 10000,
  initialProjectType = 'chung_cu',
  initialLocality = 'qcvn',
  initialBasementDensity = 90
}: GoalSeekWorkspaceProps) {
  // Goal-Seek inputs
  const [landArea, setLandArea] = useState<number>(initialLandArea);
  const [projectType, setProjectType] = useState<ProjectType>(initialProjectType);
  const [locality, setLocality] = useState<LocalityType>(initialLocality);
  const [basementDensity, setBasementDensity] = useState<number>(initialBasementDensity);
  
  const [targetApartments, setTargetApartments] = useState<number>(800);
  const [targetAvgArea, setTargetAvgArea] = useState<number>(75);
  const [efficiencyRate, setEfficiencyRate] = useState<number>(78);
  const [maxFAR, setMaxFAR] = useState<number>(10.0);
  
  // Secondary layout defaults
  const [podiumFloors, setPodiumFloors] = useState<number>(3);
  const [podiumDensityProposed, setPodiumDensityProposed] = useState<number>(40);
  
  // Filter settings
  const [selectedBlocks, setSelectedBlocks] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true
  });
  const [sortStrategy, setSortStrategy] = useState<'floors_asc' | 'density_asc' | 'far_asc' | 'hầm_asc'>('floors_asc');

  // Trigger loading state briefly during recalculations for polished responsive feel
  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);

  useEffect(() => {
    setIsSolving(true);
    const timer = setTimeout(() => setIsSolving(false), 200);
    return () => clearTimeout(timer);
  }, [landArea, projectType, locality, basementDensity, targetApartments, targetAvgArea, efficiencyRate, maxFAR, podiumFloors, podiumDensityProposed]);

  // Sync initial values of props when changed
  useEffect(() => {
    setLandArea(initialLandArea);
    setProjectType(initialProjectType);
    setLocality(initialLocality);
    setBasementDensity(initialBasementDensity);
  }, [initialLandArea, initialProjectType, initialLocality, initialBasementDensity]);

  const toggleBlockFilter = (b: number) => {
    setSelectedBlocks(prev => ({ ...prev, [b]: !prev[b] }));
  };

  // Run systematic optimization grid search
  const scenarios = useMemo<GoalSeekScenario[]>(() => {
    const list: GoalSeekScenario[] = [];
    const podiumFloorHeight = 4.5;
    const towerFloorHeight = 3.2;

    // Fixed math parameters
    const requiredNSA = targetApartments * targetAvgArea;
    const requiredResidentialGFA = requiredNSA / (efficiencyRate / 100);

    // Grid Search: Blocks (1 to 4), TowerFloors (6 to 60)
    for (let b = 1; b <= 4; b++) {
      if (!selectedBlocks[b]) continue;

      for (let floors = 6; floors <= 60; floors++) {
        const totalHeight = (podiumFloors * podiumFloorHeight) + (floors * towerFloorHeight);
        
        // Find QCVN limits for this specific combined height
        const qcvnLimit = calculateQCVNDensity(landArea, totalHeight, projectType);
        const maxTowerDensityLimit = qcvnLimit.density;

        // Required tower density to satisfy target apartments
        // towerGFA = landArea * (towerDensityProposed / 100) * floors
        const requiredTowerDensity = (requiredResidentialGFA / (landArea * floors)) * 100;

        // Check feasibility constraints
        const isValid = requiredTowerDensity >= 10 && requiredTowerDensity <= maxTowerDensityLimit;
        
        if (!isValid) continue;

        const footprintTotal = landArea * (requiredTowerDensity / 100);
        const footprintPerBlock = footprintTotal / b;

        // Skip tháp that are physically absurd (e.g. block too thin or huge)
        // Apartment block footprint must be between 300m2 and 2200m2 to make design sense
        if (footprintPerBlock < 300 || footprintPerBlock > 2200) continue;

        const podiumGFA = landArea * (podiumDensityProposed / 100) * podiumFloors;
        const totalGFA = podiumGFA + requiredResidentialGFA;
        const far = totalGFA / landArea;

        // Skip if GFA exceeds absolute extreme zoning (e.g. FAR > maxFAR + 2.0)
        if (far > maxFAR + 3.0) continue;

        // Pop rules
        const avgPeoplePerApartment = locality === 'tphcm' ? 3.5 : locality === 'dong_nai' ? 3.53 : 3.5;
        const totalPopulation = Math.round(targetApartments * avgPeoplePerApartment);

        // Required infrastructure areas m2
        const requiredEduLand = totalPopulation * 2.7;
        const requiredGreenLand = totalPopulation * 2.0;
        const requiredGovLand = totalPopulation * 0.8;
        const requiredCulturalLand = totalPopulation * 0.8;

        // Required basement parking
        const requiredCarArea = (requiredNSA * 20) / 100;
        const requiredMotorbikeArea = targetApartments * 6;
        const totalParkingAreaBasement = (requiredCarArea + requiredMotorbikeArea) * 1.5;
        const maxBasementFootprint = landArea * (basementDensity / 100);
        const requiredBasementFloors = totalParkingAreaBasement / maxBasementFootprint;
        const recommendedBasementFloors = Math.ceil(requiredBasementFloors);

        // Formulate feasibility score
        // High density + high FAR + narrow block = harder
        let rating: 'easy' | 'medium' | 'hard' = 'easy';
        if (far > maxFAR || requiredTowerDensity > maxTowerDensityLimit - 2 || floors > 40) {
          rating = 'hard';
        } else if (far > maxFAR * 0.8 || requiredTowerDensity > maxTowerDensityLimit - 6 || floors > 30) {
          rating = 'medium';
        }

        // Qualitative designer block comment
        let blockFeasibilityText = '';
        if (footprintPerBlock < 500) {
          blockFeasibilityText = `Diện tích sàn tháp thon gọn (~${Math.round(footprintPerBlock)}m²/tháp). Phù hợp tối ưu hóa cho phân khúc căn hộ cao cấp hoặc tháp boutique.`;
        } else if (footprintPerBlock <= 1000) {
          blockFeasibilityText = `Diện tích sàn tháp tiêu chuẩn (~${Math.round(footprintPerBlock)}m²/tháp). Phù hợp bố trí lõi thang tập trung, mật độ căn hộ lý tưởng (8-12 căn/sàn).`;
        } else {
          blockFeasibilityText = `Diện tích sàn tháp bản rộng (~${Math.round(footprintPerBlock)}m²/tháp). Đòi hỏi thiết kế giếng trời, xẻ khe thông gió tự nhiên hoặc chuyển đổi biên dạng tháp chữ L/U/T.`;
        }

        list.push({
          id: `b${b}-f${floors}`,
          blocks: b,
          towerFloors: floors,
          podiumFloors,
          towerDensityProps: parseFloat(requiredTowerDensity.toFixed(2)),
          maxTowerDensityLimit,
          footprintTotal,
          footprintPerBlock,
          totalGFA,
          residentialGFA: requiredResidentialGFA,
          podiumGFA,
          residentialNSA: requiredNSA,
          realApartments: targetApartments,
          far,
          isValid,
          totalHeight,
          requiredCarArea,
          requiredMotorbikeArea,
          totalParkingAreaBasement,
          requiredBasementFloors,
          recommendedBasementFloors,
          requiredEduLand,
          requiredGreenLand,
          requiredGovLand,
          requiredCulturalLand,
          totalPopulation,
          feasibilityRating: rating,
          blockFeasibilityText
        });
      }
    }

    // Sorting implementations
    return list.sort((a, b) => {
      if (sortStrategy === 'floors_asc') return a.towerFloors - b.towerFloors;
      if (sortStrategy === 'density_asc') return a.towerDensityProps - b.towerDensityProps;
      if (sortStrategy === 'far_asc') return a.far - b.far;
      if (sortStrategy === 'hầm_asc') return a.requiredBasementFloors - b.requiredBasementFloors;
      return 0;
    });
  }, [selectedBlocks, podiumFloors, podiumDensityProposed, landArea, projectType, locality, targetApartments, targetAvgArea, efficiencyRate, maxFAR, basementDensity, sortStrategy]);

  // Automatically select the first candidate if no selection exists
  useEffect(() => {
    if (scenarios.length > 0 && (!selectedScenarioId || !scenarios.some(s => s.id === selectedScenarioId))) {
      setSelectedScenarioId(scenarios[0].id);
    }
  }, [scenarios, selectedScenarioId]);

  const activeScenario = scenarios.find(s => s.id === selectedScenarioId) || null;

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto p-4 md:p-6 bg-slate-50 animate-fade-in font-sans">
      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT COLUMN: CONFIGURATION TARGETS */}
        <div className="lg:col-span-4 bg-white p-5 flex flex-col gap-5 rounded-xl border border-slate-200 shadow-sm lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto pr-1">
        
        {/* Title */}
        <div className="flex items-center gap-2 pb-3 border-b border-[#dee2e6]">
          <RefreshCw className="w-5 h-5 text-[#0056b3] shrink-0" />
          <div>
            <span className="text-[10px] uppercase font-mono font-bold text-[#6c757d]">Hệ thống phân tích tự động chuẩn QCVN</span>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1a1a1a]">Phân tích quy hoạch ngược (Goal-Seek / Reverse Planning)</h3>
          </div>
        </div>

        {/* Inputs */}
        <div className="space-y-4">
          
          {/* Target Apartments / Average area */}
          <div className="p-3 bg-[#f1f3f5] border border-[#dee2e6]/80 space-y-3">
            <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#1a1a1a] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#0056b3]" />
              CHỈ TIÊU THƯƠNG PHẨM & KINH DOANH MỤC TIÊU
            </h4>
            
            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#495057] mb-1">Mục tiêu số lượng (Căn hộ)</label>
              <input 
                type="number"
                min="50"
                max="5000"
                step="10"
                className="bg-white border border-[#dee2e6] px-3 py-1.5 text-xs font-bold text-[#0056b3] font-mono focus:outline-none focus:border-[#0056b3]"
                value={targetApartments}
                onChange={(e) => setTargetApartments(Math.max(10, parseInt(e.target.value) || 0))}
              />
            </div>

            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#495057] mb-1">Diện tích căn hộ trung bình (m²/thông thủy)</label>
              <input 
                type="number"
                min="30"
                max="250"
                className="bg-white border border-[#dee2e6] px-3 py-1.5 text-xs font-bold text-[#1a1a1a] font-mono focus:outline-none focus:border-[#0056b3]"
                value={targetAvgArea}
                onChange={(e) => setTargetAvgArea(Math.max(10, parseInt(e.target.value) || 0))}
              />
            </div>

            <div className="flex justify-between items-center text-[10px] text-[#6c757d] pt-1">
              <span>NSA mục tiêu:</span>
              <strong className="font-mono text-[#0056b3]">{(targetApartments * targetAvgArea).toLocaleString()} m²</strong>
            </div>
          </div>

          {/* Land constraints */}
          <div className="space-y-3 p-3 bg-white border border-[#dee2e6] rounded-xs">
            <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#495057]">
              KHU ĐẤT & PHÁP LÝ KHU VỰC
            </h4>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Quy mô đất (m²)</label>
                <input 
                  type="number"
                  min="1000"
                  max="1000000"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-bold font-mono focus:bg-white focus:outline-none"
                  value={landArea}
                  onChange={(e) => setLandArea(Math.max(100, parseInt(e.target.value) || 0))}
                />
              </div>

              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Mật độ hầm (%)</label>
                <input 
                  type="number"
                  min="50"
                  max="100"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-bold font-mono focus:bg-white focus:outline-none"
                  value={basementDensity}
                  onChange={(e) => setBasementDensity(Math.min(100, Math.max(10, parseInt(e.target.value) || 0)))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Loại quy hoạch</label>
                <select 
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-1 py-1 text-xs font-bold focus:bg-white cursor-pointer"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ProjectType)}
                >
                  <option value="chung_cu">Đất ở tháp</option>
                  <option value="hon_hop">Đất hỗn hợp</option>
                </select>
              </div>

              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Địa phương QCVN</label>
                <select 
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-1 py-1 text-xs font-bold focus:bg-white cursor-pointer"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value as LocalityType)}
                >
                  <option value="qcvn">Toàn quốc (BXD)</option>
                  <option value="tphcm">Hồ Chí Minh (QĐ 32)</option>
                  <option value="dong_nai">Đồng Nai (QĐ 09)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Design defaults */}
          <div className="space-y-3 p-3 bg-white border border-[#dee2e6] rounded-xs">
            <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#495057]">
              MÔ HÌNH HÓA KHỐI ĐẾ TIÊU CHUẨN & CHỈ TIÊU HỆ SỐ FAR
            </h4>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-0.5">Hệ số hiệu dụng (%)</label>
                <input 
                  type="number"
                  min="55"
                  max="95"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-bold font-mono"
                  value={efficiencyRate}
                  onChange={(e) => setEfficiencyRate(Math.min(99, Math.max(10, parseInt(e.target.value) || 0)))}
                />
              </div>

              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-0.5">Giới hạn FAR cực đại</label>
                <input 
                  type="number"
                  min="2"
                  max="25"
                  step="0.5"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-bold font-mono"
                  value={maxFAR}
                  onChange={(e) => setMaxFAR(Math.max(1, parseFloat(e.target.value) || 0))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#dee2e6] pt-2">
              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-0.5">Số tầng đế</label>
                <input 
                  type="number"
                  min="0"
                  max="6"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-mono font-bold"
                  value={podiumFloors}
                  onChange={(e) => setPodiumFloors(Math.max(0, parseInt(e.target.value) || 0))}
                />
              </div>

              <div className="flex flex-col">
                <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-0.5">Mật độ khối đế (%)</label>
                <input 
                  type="number"
                  min="10"
                  max="80"
                  className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-mono font-bold"
                  value={podiumDensityProposed}
                  onChange={(e) => setPodiumDensityProposed(Math.min(100, Math.max(0, parseInt(e.target.value) || 0)))}
                />
              </div>
            </div>
          </div>

          {/* Blocks search toggles */}
          <div className="p-3 bg-white border border-[#dee2e6]">
            <label className="text-[10px] uppercase font-bold text-[#495057] block mb-2 tracking-wider">Số Block khả dĩ cần kiểm tra</label>
            <div className="flex justify-between gap-1.5">
              {[1, 2, 3, 4].map(b => (
                <button
                  key={b}
                  onClick={() => toggleBlockFilter(b)}
                  className={`flex-1 py-1.5 font-mono text-xs font-bold border transition-all ${selectedBlocks[b] ? 'bg-[#0056b3] text-white border-[#0056b3]' : 'bg-[#f8f9fa] text-[#495057] border-[#dee2e6]'}`}
                >
                  {b} Blk
                </button>
              ))}
            </div>
          </div>

        </div>

        </div>

        {/* RIGHT COLUMN: SCENARIOS LISTS & DETAIL BLUEPRINTS */}
        <div className="lg:col-span-8 flex flex-col gap-6 lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto pr-2 custom-scrollbar">

          {/* 2. RESULT GRID / SCENARIOS PANEL */}
          <div className="bg-[#f8f9fa] p-6 rounded-none border-b border-slate-200 flex flex-col gap-4">
        
        {/* Controls menu */}
        <div className="bg-white p-4 border border-[#dee2e6] flex flex-col gap-2 shrink-0">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] text-[#1a1a1a] font-extrabold uppercase tracking-wider">
              {isSolving ? 'ĐANG TÍNH TOÁN KỊCH BẢN PHÙ HỢP...' : `DANH SÁCH PHƯƠNG ÁN QUY HOẠCH PHÙ HỢP (${scenarios.length} KỊCH BẢN KHẢ THI)`}
            </span>
            <div className="flex items-center gap-1.5 font-sans">
              <span className="text-[10px] text-[#495057] uppercase font-bold">Xếp theo tiêu chí:</span>
              <select
                className="bg-[#f8f9fa] border border-[#dee2e6] px-2 py-1 text-[10.5px] font-bold cursor-pointer"
                value={sortStrategy}
                onChange={(e) => setSortStrategy(e.target.value as any)}
              >
                <option value="floors_asc">↑ Tầng tháp tối thiểu</option>
                <option value="density_asc">↑ Mật độ tháp mỏng nhất</option>
                <option value="far_asc">↑ Hệ số sử dụng đất (FAR) tối ưu</option>
                <option value="hầm_asc">↑ Số tầng hầm tối giản</option>
              </select>
            </div>
          </div>
          {scenarios.length === 0 && (
            <div className="p-3 bg-red-50 text-red-700 text-[10px] border border-red-100 leading-normal font-medium">
              ⚠️ <strong>Không tìm thấy phương án nào!</strong> Thử hạ bớt "Target số lượng căn hộ", giảm "Diện tích trung bình", tăng "Hệ số sử dụng đất khống chế" hoặc mở rộng diện tích khu đất.
            </div>
          )}
        </div>

        {/* List of scenarios scrollable frame (Fitted for approx 4 scenarios in view) */}
        <div className="max-h-[350px] overflow-y-auto pr-1.5 custom-scrollbar border border-[#dee2e6] bg-slate-50 p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {scenarios.map((sc, scIdx) => {
              const isSelected = selectedScenarioId === sc.id;
              return (
                <div
                  key={sc.id}
                  onClick={() => setSelectedScenarioId(sc.id)}
                  className={`p-5 text-left cursor-pointer transition-all border border-solid hover:border-slate-350 ${isSelected ? 'bg-[#f0f8ff] border-[#0056b3] border-l-4 border-l-[#0056b3]' : 'bg-white border-[#dee2e6]'}`}
                >
                  <div className="flex items-start justify-between flex-wrap gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-extrabold bg-[#1a1a1a] text-white px-2 py-0.5">
                        {sc.blocks} khối tháp
                      </span>
                      <span className="font-mono text-xs font-black text-[#1a1a1a] whitespace-nowrap">
                        {sc.towerFloors} tháp + {sc.podiumFloors} đế
                      </span>
                    </div>
                    <span className={`text-[8.5px] font-extrabold uppercase px-1.5 py-0.5 border ${
                      sc.feasibilityRating === 'easy' 
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                        : sc.feasibilityRating === 'medium'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                    }`}>
                      {sc.feasibilityRating === 'easy' ? 'KHẢ THI CAO' : sc.feasibilityRating === 'medium' ? 'CẦN THUYẾT MINH' : 'ÁP LỰC DUYỆT CAO'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-4 border-t border-[#f1f3f5] pt-3 text-[10.5px] text-[#495057]">
                    <div>
                      <span className="block text-[8px] uppercase font-bold tracking-tight text-slate-500">Mật độ xây dựng</span>
                      <strong className="text-[#1a1a1a] font-mono text-xs">{sc.towerDensityProps}%</strong>
                    </div>
                    <div>
                      <span className="block text-[8px] uppercase font-bold tracking-tight text-slate-500">Hệ số sử dụng</span>
                      <strong className="text-[#1a1a1a] font-mono text-xs">{sc.far.toFixed(2)} lần</strong>
                    </div>
                    <div>
                      <span className="block text-[8px] uppercase font-bold tracking-tight text-slate-500">Hầm yêu cầu</span>
                      <strong className="text-[#1a1a1a] font-mono text-xs">{sc.recommendedBasementFloors} tầng hầm</strong>
                    </div>
                  </div>

                  <p className="text-[10px] text-[#495057] leading-relaxed mt-3.5 border-t border-slate-100 pt-2 font-medium">
                    {sc.blockFeasibilityText}
                  </p>
                  {isSelected && (
                    <div className="mt-4 flex items-center gap-1.5 text-[#0056b3] text-[9px] font-black uppercase tracking-wider bg-white p-2 border border-sky-200 justify-center">
                      <CheckCircle className="w-3.5 h-3.5 text-sky-600" />
                      Đang chọn trình bày chi tiết
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* 3. DETAILED COMPREHENSIVE RESULTS */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col gap-6 shadow-sm">
        
        {activeScenario ? (
          <>
            {/* Header detail */}
            <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[#dee2e6] pb-3 gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold font-mono text-[#0056b3]">Phương án tuyển chọn tối ưu</span>
                <h4 className="text-sm font-extrabold pb-0.5 text-slate-900">
                  {activeScenario.blocks} Tháp x {activeScenario.towerFloors} Tầng Tháp (+ {activeScenario.podiumFloors} Tầng Đế)
                </h4>
              </div>

              <button
                onClick={() => onApplyPreset({
                  projectName: `Phương án Reverse ${activeScenario.blocks} tháp`,
                  landArea,
                  projectType,
                  locality,
                  podiumFloors: activeScenario.podiumFloors,
                  towerFloors: activeScenario.towerFloors,
                  podiumDensityProposed,
                  towerDensityProposed: activeScenario.towerDensityProps,
                  efficiencyRate,
                  avgApartmentArea: targetAvgArea,
                  basementDensity
                })}
                className="bg-[#0056b3] hover:bg-[#004085] text-white shrink-0 px-3.5 py-2 font-bold uppercase tracking-wider text-[10.5px] cursor-pointer flex items-center justify-center gap-1.5 transition-all shadow-sm rounded-none border border-[#0056b3]"
              >
                <span>Nhập vào FS chính</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* BLOCK ARCHITECTURAL BLUEPRINT 3D REPRESENTATION */}
            <div className="bg-[#1a1a1a] p-4 text-center relative flex flex-col justify-center select-none overflow-hidden h-44">
              
              <div className="absolute top-2 left-2 flex gap-1.5 text-[9px] uppercase font-bold text-[#868e96] font-mono">
                <Layers className="w-3 h-3 text-[#339af0]" />
                <span>MÔ HÌNH HÓA THÔ</span>
              </div>

              <div className="absolute top-2 right-2 text-[9px] uppercase font-bold text-emerald-500 font-mono">
                S_tháp TB: {Math.round(activeScenario.footprintPerBlock).toLocaleString()} m²
              </div>

              {/* Render dynamic blocks side-by-side */}
              <div className="flex justify-center items-end gap-5 mt-6 h-28 relative z-10">
                {Array.from({ length: activeScenario.blocks }).map((_, bIdx) => {
                  return (
                    <div key={bIdx} className="flex flex-col items-center justify-end h-full w-14 shrink-0">
                      {/* Tower blocks */}
                      <div 
                        className="bg-sky-500/80 hover:bg-sky-500 border border-sky-400/60 w-full flex flex-col items-center justify-center relative transition-all shadow-md group border-b-0"
                        style={{ height: `${Math.min(75, Math.max(25, activeScenario.towerFloors * 1.5))}px` }}
                      >
                        <span className="font-mono text-[9px] font-bold text-white tracking-widest leading-none drop-shadow-md">
                          T{activeScenario.towerFloors}
                        </span>
                        
                        {/* Floor stripes */}
                        <div className="absolute inset-0 flex flex-col justify-between opacity-30 pointer-events-none">
                          {Array.from({ length: Math.min(8, Math.floor(activeScenario.towerFloors / 3)) }).map((_, idx) => (
                            <div key={idx} className="h-px bg-white w-full"></div>
                          ))}
                        </div>
                      </div>

                      {/* Podium Blocks */}
                      {activeScenario.podiumFloors > 0 && (
                        <div 
                          className="bg-zinc-600/90 border border-zinc-500 w-16 h-8 flex items-center justify-center relative shadow-sm border-t-0 select-none cursor-help shrink-0"
                          title="Tầng khối đế tiện ích chung cư"
                        >
                          <span className="font-mono text-[9px] font-bold text-white select-none">Đế:{activeScenario.podiumFloors}T</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 text-[9.5px] text-[#adb5bd] font-mono border-t border-[#343a40] pt-1.5 flex justify-between">
                <span>Tổng chiều cao: ~{activeScenario.totalHeight.toFixed(1)}m</span>
                <span>Mật độ tháp: {activeScenario.towerDensityProps}% / QCVN {activeScenario.maxTowerDensityLimit}%</span>
              </div>
            </div>

            {/* KEY METRICS BOARD */}
            <div className="space-y-3.5 text-xs text-[#495057]">
              
              <h5 className="font-bold border-b border-[#dee2e6] pb-1.5 uppercase text-[#1a1a1a] text-[10px] tracking-wider font-sans">
                A. Chỉ tiêu sử dụng đất và xây dựng
              </h5>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6] font-mono">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96] font-sans">Mật độ xây dựng khối tháp</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <strong className="text-sm font-extrabold text-[#1a1a1a]">{activeScenario.towerDensityProps}%</strong>
                    <span className="text-[9px] text-[#868e96]">tối đa {activeScenario.maxTowerDensityLimit}%</span>
                  </div>
                </div>

                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6] font-mono">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96] font-sans">Hệ số sử dụng đất (FAR)</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <strong className="text-sm font-extrabold text-[#1a1a1a]">{activeScenario.far.toFixed(2)} lần</strong>
                    <span className="text-[9px] text-[#868e96]">mục tiêu {maxFAR} lần</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6]">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96]">Tổng diện tích tháp (GFA khối ở)</span>
                  <strong className="text-sm font-extrabold text-[#1a1a1a] font-mono">{(Math.round(activeScenario.residentialGFA)).toLocaleString()} m²</strong>
                </div>

                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6]">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96] font-sans">Sản phẩm NSA đạt được</span>
                  <strong className="text-sm font-extrabold text-emerald-600 font-mono">{(Math.round(activeScenario.residentialNSA)).toLocaleString()} m²</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6]">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96]">Diện tích sàn khối tháp mỗi tháp</span>
                  <strong className="text-xs font-bold text-[#1a1a1a] font-mono">
                    {(Math.round(activeScenario.residentialGFA / activeScenario.blocks)).toLocaleString()} m²/sàn tháp
                  </strong>
                </div>

                <div className="bg-[#f8f9fa] p-2.5 border border-[#dee2e6]">
                  <span className="block text-[8px] uppercase font-bold tracking-tight text-[#868e96]">Diện tích lô thô mỗi block</span>
                  <strong className="text-xs font-bold text-[#1a1a1a] font-mono">
                    {Math.round(activeScenario.footprintPerBlock).toLocaleString()} m²/sàn thô
                  </strong>
                </div>
              </div>

              {/* STAT STATIC PARKING CRITERIONS */}
              <h5 className="font-bold border-b border-[#dee2e6] pb-1.5 uppercase text-[#1a1a1a] text-[10px] tracking-wider font-sans pt-2">
                B. Khảo sát Giao thông tĩnh & Số tầng hầm tối đa
              </h5>
              
              <div className="p-3 bg-indigo-50/50 border border-indigo-100 flex flex-col md:flex-row gap-3 md:items-center justify-between">
                <div>
                  <span className="block text-[9px] uppercase font-bold text-[#4c6ef5] font-sans">Quy đổi tầng hầm kỹ thuật</span>
                  <strong className="text-sm font-extrabold text-[#1a1a1a] font-mono">
                    {activeScenario.recommendedBasementFloors} tầng hầm đỗ xe
                  </strong>
                  <p className="text-[10px] text-[#6c757d] leading-tight mt-0.5">
                    Cho mật độ hầm {basementDensity}% trên lô đất ({Math.round(landArea * basementDensity / 100).toLocaleString()} m²)
                  </p>
                </div>
                <div className="text-right font-mono text-[10px] shrink-0 border-l border-indigo-200 pl-3">
                  <div className="text-[#868e96]">Ô tô: {Math.round(activeScenario.requiredCarArea).toLocaleString()} m²</div>
                  <div className="text-[#868e96]">Xe máy: {Math.round(activeScenario.requiredMotorbikeArea).toLocaleString()} m²</div>
                  <div className="mt-0.5 text-[#1a1a1a] font-bold">Tổng hầm: {Math.round(activeScenario.totalParkingAreaBasement).toLocaleString()} m²</div>
                </div>
              </div>

              {/* STAT STATIC INFRASTRUCTURE REQ */}
              <h5 className="font-bold border-b border-[#dee2e6] pb-1.5 uppercase text-[#1a1a1a] text-[10px] tracking-wider font-sans pt-2">
                C. Hạ tầng xã hội & Cây xanh bắt buộc (QCVN 01)
              </h5>

              <p className="text-[10px] text-[#868e96] leading-relaxed">
                Phương án tạo tải trọng dân số quy đổi <strong>{activeScenario.totalPopulation.toLocaleString()} người</strong> (mặc định 3.5 người/căn). Chủ đầu tư cần liên kết/bổ sung quỹ đất công cộng hoặc đóng góp ngân sách bồi hoàn hạ tầng:
              </p>

              <div className="grid grid-cols-2 gap-3 text-[11px] font-mono">
                <div className="border border-[#dee2e6] p-2 flex justify-between bg-[#f8f9fa]">
                  <span className="text-[#6c757d] font-sans">🏫 Đất học đường:</span>
                  <strong className="text-emerald-700">{Math.round(activeScenario.requiredEduLand).toLocaleString()} m²</strong>
                </div>

                <div className="border border-[#dee2e6] p-2 flex justify-between bg-[#f8f9fa]">
                  <span className="text-[#6c757d] font-sans">🌿 Cây xanh đơn vị:</span>
                  <strong className="text-emerald-700">{Math.round(activeScenario.requiredGreenLand).toLocaleString()} m²</strong>
                </div>

                <div className="border border-[#dee2e6] p-2 flex justify-between bg-[#f8f9fa]">
                  <span className="text-[#6c757d] font-sans">🏥 Đất y tế chính:</span>
                  <strong className="text-neutral-700">{Math.round(activeScenario.requiredGovLand).toLocaleString()} m²</strong>
                </div>

                <div className="border border-[#dee2e6] p-2 flex justify-between bg-[#f8f9fa]">
                  <span className="text-[#6c757d] font-sans">🎭 Đất nhà văn hóa:</span>
                  <strong className="text-neutral-700">{Math.round(activeScenario.requiredCulturalLand).toLocaleString()} m²</strong>
                </div>
              </div>

              <div className="mt-2 text-[10px] text-[#868e96] leading-relaxed bg-[#f8f9fa] p-2.5 border border-[#dee2e6]">
                💡 <strong>Lời khuyên thiết kế:</strong> Đối với mảnh đất {landArea.toLocaleString()}m², nếu quỹ đất xã hội yêu cầu vượt quá diện tích trống của tòa nhà, hãy tận dụng dải lùi ranh giới và tầng kỹ thuật tháp/podium áp dụng mảng xanh tầng cao để cộng dồn mảng xanh tiện ích cho cư dân.
              </div>

            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border-2 border-dashed border-[#dee2e6] text-[#6c757d] min-h-[300px]">
            <Building2 className="w-12 h-12 mb-3 text-slate-400 animate-pulse" />
            <p className="text-xs font-extrabold uppercase tracking-widest text-slate-800">LỰA CHỌN PHƯƠNG ÁN TRÌNH BÀY CHI TIẾT</p>
            <p className="text-[11px] text-slate-500 mt-2 max-w-md leading-relaxed">
              Hệ thống đã tự động tính toán và tối ưu hóa hàng trăm kịch bản phối hợp số block và chiều cao tháp đáp ứng mục tiêu quy hoạch. Vui lòng chọn một phương án trong danh dách ở trên để xem thuyết minh phân tích chuyên sâu.
            </p>
          </div>
        )}

      </div>

        </div>

      </div>

    </div>
  );
}
