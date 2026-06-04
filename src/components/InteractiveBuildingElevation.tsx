import React, { useState, useMemo } from 'react';
import { 
  Building2, 
  Layers, 
  Car, 
  ArrowUp, 
  ArrowDown, 
  Info, 
  Maximize2, 
  Compass, 
  Flame, 
  Cpu, 
  Home, 
  Briefcase, 
  FileText 
} from 'lucide-react';
import { FSInput, FSResult } from '../types';

interface InteractiveBuildingElevationProps {
  input: FSInput;
  result: FSResult;
}

interface FloorItem {
  id: string;
  floorNumber: number; // Positive for above ground, negative for basements
  label: string; // e.g., "Tầng 12", "Hầm B2"
  type: 'basement' | 'podium' | 'tower' | 'refuge' | 'roof';
  usage: string;
  gfa: number;
  nsa: number;
  height: number;
  elevationBottom: number;
  elevationTop: number;
  density: number;
}

export default function InteractiveBuildingElevation({ input, result }: InteractiveBuildingElevationProps) {
  const [hoveredFloorId, setHoveredFloorId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'tower' | 'podium' | 'basement'>('all');
  const [isSummarized, setIsSummarized] = useState<boolean>(false);

  // Core dimensional math
  const landArea = input.landArea;
  const numPodiumFloors = input.podiumFloors;
  const numTowerFloors = input.towerFloors;
  const numBasementFloors = result.recommendedBasementFloors;

  const podiumHeight = input.podiumFloorHeight;
  const towerHeight = input.towerFloorHeight;
  const basementHeight = 3.3; // Standard underground floor height

  // Density actual calculations used in qcvn.ts
  const podiumDensityActual = Math.min(input.podiumDensityProposed, result.maxPodiumDensityLimit);
  const towerDensityActual = Math.min(input.towerDensityProposed, result.interpolatedMaxDensity);

  // Typical Floor GFAs
  const typicalPodiumGFA = landArea * (podiumDensityActual / 100);
  const typicalTowerGFA = landArea * (towerDensityActual / 100);
  // Divide basement area equally between the recommended basement floors
  const typicalBasementGFA = numBasementFloors > 0 
    ? result.totalParkingAreaBasement / numBasementFloors 
    : 0;

  // Efficiency rates
  const residEfficiency = input.efficiencyRate / 100;
  const commEfficiency = 0.70; // 70% standard commercial efficiency

  // Constructing full list of floors from roof down to lowest basement
  const floorsData: FloorItem[] = useMemo(() => {
    const list: FloorItem[] = [];

    // Total building height above ground
    const totalAboveHeight = (numPodiumFloors * podiumHeight) + (numTowerFloors * towerHeight);

    // 1. ROOF LEVEL (Representing the top slab/roof cap)
    list.push({
      id: 'roof',
      floorNumber: numPodiumFloors + numTowerFloors + 1,
      label: 'Mái / Roof',
      type: 'roof',
      usage: 'Kỹ thuật mái / Bể nước / Chống sét',
      gfa: typicalTowerGFA * 0.15, // standard minor rooftop mechanical area
      nsa: 0,
      height: 2.0,
      elevationBottom: totalAboveHeight,
      elevationTop: totalAboveHeight + 2.0,
      density: towerDensityActual * 0.15,
    });

    // 2. TOWER FLOORS (Căn hộ)
    // If building is high-rise (e.g. above 25 floors or total height > 80m), we designate a mid tower floor as refuge/mechanical (Tầng lánh nạn)
    // Vietnam standard QCVN 06:2022/BXD: High rise above 100m needs a dedicated refuge floor (Tầng lánh nạn) every 30-40 floors
    const refugeFloorNum = totalAboveHeight > 80 && numTowerFloors > 20 
      ? numPodiumFloors + Math.round(numTowerFloors * 0.5) 
      : -1;

    for (let i = numTowerFloors; i >= 1; i--) {
      const activeFloorNum = numPodiumFloors + i;
      const elBottom = (numPodiumFloors * podiumHeight) + ((i - 1) * towerHeight);
      const elTop = elBottom + towerHeight;

      if (activeFloorNum === refugeFloorNum) {
        list.push({
          id: `floor-${activeFloorNum}`,
          floorNumber: activeFloorNum,
          label: `Tầng ${activeFloorNum}`,
          type: 'refuge',
          usage: 'Tầng kỹ thuật & Lánh nạn (Refuge / Mechanical)',
          gfa: typicalTowerGFA,
          nsa: 0, // Technical space has no commercial area
          height: towerHeight,
          elevationBottom: elBottom,
          elevationTop: elTop,
          density: towerDensityActual,
        });
      } else {
        list.push({
          id: `floor-${activeFloorNum}`,
          floorNumber: activeFloorNum,
          label: `Tầng ${activeFloorNum}`,
          type: 'tower',
          usage: `Căn hộ Ở điển hình (Residential Apartment)`,
          gfa: typicalTowerGFA,
          nsa: typicalTowerGFA * residEfficiency,
          height: towerHeight,
          elevationBottom: elBottom,
          elevationTop: elTop,
          density: towerDensityActual,
        });
      }
    }

    // 3. PODIUM FLOORS (Bán lẻ / Văn phòng / Sảnh)
    for (let i = numPodiumFloors; i >= 1; i--) {
      const elBottom = (i - 1) * podiumHeight;
      const elTop = i * podiumHeight;
      let usageDesc = `Thương mại - Dịch vụ (Retail Commercial & F&B)`;
      if (i === 1) {
        usageDesc = `Sảnh chính / Shophouse thương mại (Grand Lobby & Shophouses)`;
      }

      list.push({
        id: `floor-${i}`,
        floorNumber: i,
        label: `Tầng ${i} (Đế)`,
        type: 'podium',
        usage: usageDesc,
        gfa: typicalPodiumGFA,
        nsa: typicalPodiumGFA * commEfficiency,
        height: podiumHeight,
        elevationBottom: elBottom,
        elevationTop: elTop,
        density: podiumDensityActual,
      });
    }

    // 4. BASEMENT FLOORS (Đỗ xe - Hầm)
    for (let i = 1; i <= numBasementFloors; i++) {
      const elTop = -(i - 1) * basementHeight;
      const elBottom = -i * basementHeight;

      list.push({
        id: `basement-${i}`,
        floorNumber: -i,
        label: `Hầm B${i}`,
        type: 'basement',
        usage: i === 1 ? 'Đỗ xe ô tô & Trạm điện hạ tầng' : 'Đỗ xe máy & Phòng kỹ thuật nước / Chữa cháy',
        gfa: typicalBasementGFA,
        nsa: 0, // Parking space, no residential direct NSA
        height: basementHeight,
        elevationBottom: elBottom,
        elevationTop: elTop,
        density: input.basementDensity,
      });
    }

    return list;
  }, [
    numPodiumFloors,
    numTowerFloors,
    numBasementFloors,
    podiumHeight,
    towerHeight,
    basementHeight,
    typicalPodiumGFA,
    typicalTowerGFA,
    typicalBasementGFA,
    residEfficiency,
    podiumDensityActual,
    towerDensityActual,
    input.basementDensity
  ]);

  // Aggregate stats
  const aboveGFA = result.totalGFA;
  const belowGFA = result.totalParkingAreaBasement;
  const totalCommercialNSA = result.commercialNSA || (result.podiumGFA * 0.70); // fallback if not supplied
  const totalResidentialNSA = result.residentialNSA;
  const totalPhysicalHeight = (numPodiumFloors * podiumHeight) + (numTowerFloors * towerHeight);

  // Filtered Floors Data for the Ledger List
  const filteredFloors = useMemo(() => {
    if (filterType === 'all') return floorsData;
    if (filterType === 'tower') return floorsData.filter(f => f.type === 'tower' || f.type === 'refuge' || f.type === 'roof');
    if (filterType === 'podium') return floorsData.filter(f => f.type === 'podium');
    if (filterType === 'basement') return floorsData.filter(f => f.type === 'basement');
    return floorsData;
  }, [floorsData, filterType]);

  // Render a Grouped Summarized view to avoid 40+ rows clutter when toggled
  const groupedFloorsSummary = useMemo(() => {
    const groups: {
      title: string;
      range: string;
      qty: number;
      type: string;
      avgGfa: number;
      avgNsa: number;
      totalGfa: number;
      totalNsa: number;
      height: number;
      elevation: string;
      color: string;
    }[] = [];

    // Tower group
    const towerFloorsOnly = floorsData.filter(f => f.type === 'tower');
    if (towerFloorsOnly.length > 0) {
      groups.push({
        title: 'Phân khu Khối tháp Căn hộ',
        range: `Tầng ${towerFloorsOnly[towerFloorsOnly.length - 1].floorNumber} - Tầng ${towerFloorsOnly[0].floorNumber}`,
        qty: towerFloorsOnly.length,
        type: 'Chung cư cao cấp',
        avgGfa: typicalTowerGFA,
        avgNsa: typicalTowerGFA * residEfficiency,
        totalGfa: towerFloorsOnly.reduce((sum, f) => sum + f.gfa, 0),
        totalNsa: towerFloorsOnly.reduce((sum, f) => sum + f.nsa, 0),
        height: towerHeight,
        elevation: `+${towerFloorsOnly[towerFloorsOnly.length - 1].elevationBottom.toFixed(1)}m đến +${towerFloorsOnly[0].elevationTop.toFixed(1)}m`,
        color: 'bg-sky-500/10 text-sky-700 border-sky-200'
      });
    }

    // Refuge/Technical if any
    const refugeFloorsOnly = floorsData.filter(f => f.type === 'refuge');
    if (refugeFloorsOnly.length > 0) {
      refugeFloorsOnly.forEach(rf => {
        groups.push({
          title: `Tầng Lánh nạn & Kỹ thuật (${rf.label})`,
          range: rf.label,
          qty: 1,
          type: 'Kỹ thuật / An toàn QCVN 06',
          avgGfa: rf.gfa,
          avgNsa: 0,
          totalGfa: rf.gfa,
          totalNsa: 0,
          height: rf.height,
          elevation: `+${rf.elevationBottom.toFixed(1)}m đến +${rf.elevationTop.toFixed(1)}m`,
          color: 'bg-emerald-500/10 text-emerald-700 border-emerald-200'
        });
      });
    }

    // Podium group
    const podiumFloorsOnly = floorsData.filter(f => f.type === 'podium');
    if (podiumFloorsOnly.length > 0) {
      groups.push({
        title: 'Phân khu Khối đế Thương mại',
        range: `Tầng 1 - Tầng ${podiumFloorsOnly.length}`,
        qty: podiumFloorsOnly.length,
        type: 'Thương mại - Retail - Sảnh',
        avgGfa: typicalPodiumGFA,
        avgNsa: typicalPodiumGFA * commEfficiency,
        totalGfa: podiumFloorsOnly.reduce((sum, f) => sum + f.gfa, 0),
        totalNsa: podiumFloorsOnly.reduce((sum, f) => sum + f.nsa, 0),
        height: podiumHeight,
        elevation: `0.0m đến +${podiumFloorsOnly[0].elevationTop.toFixed(1)}m`,
        color: 'bg-amber-500/10 text-amber-700 border-amber-200'
      });
    }

    // Basements group
    const basementFloorsOnly = floorsData.filter(f => f.type === 'basement');
    if (basementFloorsOnly.length > 0) {
      groups.push({
        title: 'Phân khu Kỹ thuật & Sàn hầm xe',
        range: `Hầm B1 - Hầm B${basementFloorsOnly.length}`,
        qty: basementFloorsOnly.length,
        type: 'Giao thông tĩnh GFA Hầm xe',
        avgGfa: typicalBasementGFA,
        avgNsa: 0,
        totalGfa: basementFloorsOnly.reduce((sum, f) => sum + f.gfa, 0),
        totalNsa: 0,
        height: basementHeight,
        elevation: `-${(basementFloorsOnly.length * basementHeight).toFixed(1)}m đến 0.0m`,
        color: 'bg-slate-500/10 text-slate-700 border-slate-200'
      });
    }

    return groups;
  }, [floorsData, typicalTowerGFA, typicalPodiumGFA, typicalBasementGFA, residEfficiency, towerHeight, podiumHeight, basementHeight]);

  // Max dimension calculations to scale the viewport proportionately
  // Find extreme heights
  const minElevation = floorsData.length > 0 ? floorsData[floorsData.length - 1].elevationBottom : -10;
  const maxElevation = floorsData.length > 0 ? floorsData[0].elevationTop : 100;
  const buildingHeightSpan = maxElevation - minElevation;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full items-stretch">
      
      {/* COLUMN 1: PROPORTIONAL 2D ELEVATION DISPLAY MODEL (S_đế vs S_tháp) */}
      <div className="lg:col-span-5 bg-[#0f172a] rounded-lg border border-[#1e293b] p-5 flex flex-col justify-between relative shadow-xl min-h-[460px]">
        
        {/* MODEL COMPASS META HEADER */}
        <div className="flex justify-between items-start mb-4 select-none">
          <div className="space-y-1">
            <div className="text-[9px] font-mono font-bold text-sky-400 uppercase tracking-widest flex items-center gap-1">
              <Compass className="w-3 h-3 text-sky-400 rotate-45" />
              <span>Sơ phác Mặt đứng Đúng tỷ lệ</span>
            </div>
            <h4 className="text-xs font-bold text-slate-100 font-sans tracking-tight">
              {input.projectName || "Dự án Hiện tại"}
            </h4>
          </div>
          <div className="text-right text-[10px] font-mono text-slate-400 shrink-0">
            <div>Tổng Cao: <span className="text-emerald-400 font-bold font-mono">+{totalPhysicalHeight.toFixed(1)}m</span></div>
            <div>Móng hầm: <span className="text-slate-400 font-bold font-mono">-${(numBasementFloors * basementHeight).toFixed(1)}m</span></div>
          </div>
        </div>

        {/* PROPORTIONAL SCHEMATIC DRAWING VIEWER */}
        <div className="flex-1 flex flex-col justify-end items-center relative py-6 px-2 overflow-hidden w-full select-none bg-slate-950/40 rounded border border-slate-900 min-h-[300px]">
          
          {/* TOP SKY GRADIENT */}
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-sky-950/20 to-transparent pointer-events-none" />

          {/* BACKGROUND ELEVATION CALIBRATE RULERS */}
          <div className="absolute left-2.5 inset-y-10 w-px border-l border-dashed border-slate-800 pointer-events-none flex flex-col justify-between text-[8px] font-mono text-slate-500">
            <div>+{totalPhysicalHeight.toFixed(0)}m</div>
            <div>+{(totalPhysicalHeight * 0.75).toFixed(0)}m</div>
            <div>+{(totalPhysicalHeight * 0.50).toFixed(0)}m</div>
            <div>+{(totalPhysicalHeight * 0.25).toFixed(0)}m</div>
            <div className="text-emerald-500 font-bold">±0.00 (Mặt đất)</div>
            <div>-${(numBasementFloors * basementHeight).toFixed(0)}m</div>
          </div>

          {/* DYNAMIC SCALED CROSS-BUILDING */}
          <div className="w-full flex-1 max-w-[280px] flex flex-col justify-end items-center relative mt-4 h-full">
            
            {/* 1. ROOF TOP VENT / CRANE VECTOR ACCENT */}
            <div className="w-10 h-3 border-x border-slate-700 flex justify-center items-end relative z-20">
              <div className="w-px h-6 bg-red-400 absolute top-[-10px] animate-pulse">
                <span className="absolute top-0 left-[-1.5px] w-1 h-1 rounded-full bg-red-400 inline-block" />
              </div>
            </div>

            {/* 2. ABOVE GROUND FLOORS STACK (TOWER + PODIUM) */}
            <div className="w-full flex flex-col justify-end items-center relative z-10">
              {floorsData.map((floor) => {
                const isHovered = hoveredFloorId === floor.id;
                
                // Calculate display height on screen. 
                // We map total buildingHeightSpan (e.g. 100m) to say 280px total view height
                const scaledHeightPx = Math.max(2, (floor.height / buildingHeightSpan) * 260);

                // Calculate horizontal width based on proportional densities!
                // This directly achieves the requested constraint: "thể hiện đúng tỉ lệ giữa khối tháp và khối đế"
                let widthPct = 100;
                let bgStyleColorClass = '';
                let borderStyleClass = '';

                if (floor.type === 'roof') {
                  widthPct = Math.min(85, Math.max(25, towerDensityActual * 1.3));
                  bgStyleColorClass = isHovered ? 'bg-slate-700' : 'bg-slate-800';
                  borderStyleClass = 'border-slate-600';
                } else if (floor.type === 'refuge') {
                  widthPct = Math.min(90, Math.max(30, towerDensityActual * 1.5));
                  bgStyleColorClass = isHovered 
                    ? 'bg-rose-500/70 border-rose-400' 
                    : 'bg-rose-600/40 border-rose-500/60';
                  borderStyleClass = 'border-rose-400 animate-pulse';
                } else if (floor.type === 'tower') {
                  widthPct = Math.min(90, Math.max(25, towerDensityActual * 1.5));
                  bgStyleColorClass = isHovered 
                    ? 'bg-sky-400/95 shadow-md shadow-sky-500/15' 
                    : 'bg-sky-600/65';
                  borderStyleClass = isHovered ? 'border-sky-300' : 'border-sky-700/60';
                } else if (floor.type === 'podium') {
                  widthPct = Math.min(98, Math.max(35, podiumDensityActual * 1.5));
                  bgStyleColorClass = isHovered 
                    ? 'bg-amber-400/95 shadow-md shadow-amber-500/20' 
                    : 'bg-amber-500/65';
                  borderStyleClass = isHovered ? 'border-amber-300' : 'border-amber-600/60';
                } else if (floor.type === 'basement') {
                  widthPct = Math.min(98, Math.max(40, input.basementDensity * 1.0));
                  bgStyleColorClass = isHovered 
                    ? 'bg-emerald-400/95 shadow-md' 
                    : 'bg-slate-600/80';
                  borderStyleClass = isHovered ? 'border-emerald-300' : 'border-slate-500';
                }

                return (
                  <div
                    key={floor.id}
                    onMouseEnter={() => setHoveredFloorId(floor.id)}
                    onMouseLeave={() => setHoveredFloorId(null)}
                    style={{ 
                      width: `${widthPct}%`, 
                      height: `${scaledHeightPx}px`,
                      margin: '0.5px 0' // Subtle joint gap line
                    }}
                    className={`transition-all duration-150 cursor-pointer border-t border-x ${borderStyleClass} ${bgStyleColorClass} flex items-center justify-center relative group`}
                  >
                    
                    {/* Tiny Windows grid decorations inside each typical floor */}
                    {floor.type === 'tower' && (
                      <div className="absolute inset-0 grid grid-cols-6 gap-0.5 opacity-25 p-0.5 pointer-events-none">
                        {Array.from({ length: 6 }).map((_, fIdx) => (
                          <div key={fIdx} className="bg-slate-100 rounded-xs h-full" />
                        ))}
                      </div>
                    )}

                    {floor.type === 'podium' && (
                      <div className="absolute inset-0 grid grid-cols-12 gap-0.5 opacity-30 p-0.5 pointer-events-none">
                        {Array.from({ length: 12 }).map((_, fIdx) => (
                          <div key={fIdx} className="bg-amber-100 rounded-sm h-full" />
                        ))}
                      </div>
                    )}

                    {/* Left & Right vertical core/shearglow lines to signify stability */}
                    {floor.type === 'tower' && (
                      <div className="absolute left-1/4 h-full w-[2px] bg-sky-900/40 pointer-events-none" />
                    )}

                    {/* TEXT LABELS OVERLAID ON SIGNIFICANT HOVER / TALL TYPICAL FLOORS */}
                    {isHovered && (
                      <span className="absolute text-[8px] tracking-tighter text-slate-950 font-bold z-30 pointer-events-none px-1 bg-white/90 rounded-xs uppercase leading-none transform -translate-y-1/2 top-1/2 truncate border border-slate-300">
                        {floor.label}: {Math.round(floor.gfa).toLocaleString()}m²
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 3. GROUND REGION LINE (0.00m DATUM) */}
            <div className="w-full relative z-20 flex items-center">
              <div className="w-full h-1 bg-[#1e293b] border-y border-emerald-500 relative flex justify-between items-center px-1">
                <span className="text-[7px] font-mono text-emerald-400 font-bold uppercase tracking-widest skew-x-12">GROUND ±0.00</span>
                <span className="text-[7px] font-mono text-slate-400 shrink-0 select-none">MẶT ĐẤT</span>
              </div>
            </div>

          </div>

        </div>

        {/* DYNAMIC SELECTED FLOOR DETAIL BOX AT BOTTOM */}
        <div className="mt-4 bg-[#1e293b]/70 border border-slate-800 rounded p-3 select-none h-[128px] flex flex-col justify-between">
          {hoveredFloorId ? (
            (() => {
              const selectedItem = floorsData.find(f => f.id === hoveredFloorId);
              if (!selectedItem) return null;
              return (
                <div className="space-y-1 w-full text-left">
                  <div className="flex justify-between items-center border-b border-slate-800/80 pb-1">
                    <span className="flex items-center gap-1.5 font-bold text-xs text-white truncate max-w-[170px]">
                      {selectedItem.type === 'basement' && <Car className="w-3.5 h-3.5 text-zinc-400" />}
                      {selectedItem.type === 'podium' && <Building2 className="w-3.5 h-3.5 text-amber-400" />}
                      {selectedItem.type === 'refuge' && <Flame className="w-3.5 h-3.5 text-rose-400" />}
                      {selectedItem.type === 'tower' && <Layers className="w-3.5 h-3.5 text-sky-400" />}
                      {selectedItem.label}
                    </span>
                    <span className="font-mono text-[9px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700 shrink-0">
                      Cốt: {selectedItem.elevationBottom.toFixed(1)}m đến {selectedItem.elevationTop.toFixed(1)}m
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                    <div>Mật độ XD: <strong className="text-white font-mono">{selectedItem.density.toFixed(1)}%</strong></div>
                    <div>Chiều cao: <strong className="text-white font-mono">{selectedItem.height.toFixed(1)}m</strong></div>
                    <div className="col-span-2 text-sky-400 border-t border-slate-800/30 pt-0.5 mt-0.5 truncate text-[10.5px]">
                      GFA Sàn thô: <strong className="text-white font-mono">{Math.round(selectedItem.gfa).toLocaleString()} m²</strong>
                    </div>
                    {selectedItem.nsa > 0 && (
                      <div className="col-span-2 text-emerald-400 text-[10.5px]">
                        NSA Thương phẩm: <strong className="text-white font-mono">{Math.round(selectedItem.nsa).toLocaleString()} m²</strong>
                      </div>
                    )}
                    <p className="col-span-2 text-[9px] text-slate-400 italic leading-snug truncate mt-0.5" title={selectedItem.usage}>
                      * {selectedItem.usage}
                    </p>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="text-[10.5px] text-slate-400 leading-relaxed text-center flex flex-col items-center justify-center gap-1 h-full w-full py-1">
              <Info className="w-4 h-4 text-sky-400 shrink-0 animate-pulse" />
              <span className="max-w-[210px] md:max-w-xs leading-normal">Di chuột hoặc chạm vào từng tầng ở mô hình để xem cụ thể m² GFA, diện tích thương phẩm NSA & Cao độ kỹ thuật.</span>
            </div>
          )}
        </div>

      </div>

      {/* COLUMN 2: FULL SPATIAL LEDGER PAGE (CHIA DIÊN TÍCH KHÔNG GIAN) */}
      <div className="lg:col-span-7 bg-white rounded-lg border border-[#dee2e6] p-5 flex flex-col justify-between shadow-xs">
        
        {/* HEADER / LEDGER ACTION BAR */}
        <div className="space-y-3 border-b border-[#dee2e6] pb-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <h4 className="text-xs font-bold text-[#1a1a1a] uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#0056b3]" />
              <span>Bảng Định Mức Phân Bổ Không Gian</span>
            </h4>
            
            {/* VIEW MODE REGULATORS */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setIsSummarized(false)}
                className={`px-2.5 py-1 text-[10px] font-bold border transition-colors ${!isSummarized ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-slate-50 text-[#6c757d] border-[#dee2e6] hover:text-[#1a1a1a]'}`}
              >
                Từng Tầng
              </button>
              <button
                onClick={() => {
                  setIsSummarized(true);
                  setFilterType('all');
                }}
                className={`px-2.5 py-1 text-[10px] font-bold border transition-colors ${isSummarized ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-slate-50 text-[#6c757d] border-[#dee2e6] hover:text-[#1a1a1a]'}`}
              >
                Gộp Phân Khu
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[#495057] leading-relaxed">
            Dựa trên thông số quy chuẩn <strong>QCVN 01:21/BXD</strong> và thiết kế, tổng diện tích sàn nổi xây dựng thô được chia tách cho từng tầng cụ thể sau đây:
          </p>

          {/* LEDGER FILTERS (ONLY ACTIVE WHEN NOT SUMMARIZED) */}
          {!isSummarized && (
            <div className="flex items-center gap-1 text-[10px] bg-[#f8f9fa] p-1.5 border border-[#dee2e6] rounded">
              <span className="text-[#6c757d] font-bold px-1 uppercase text-[9px] tracking-wider shrink-0">Bộ lọc:</span>
              <div className="flex flex-wrap gap-1">
                {(['all', 'tower', 'podium', 'basement'] as const).map(type => (
                  <button
                    key={type}
                    onClick={() => setFilterType(type)}
                    className={`px-2.5 py-0.5 rounded-sm border capitalize text-[9.5px] font-bold transition-all ${filterType === type ? 'bg-blue-50 text-[#0056b3] border-blue-200 shadow-2xs' : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'}`}
                  >
                    {type === 'all' ? 'Tất cả' : type === 'tower' ? 'Khối Tháp' : type === 'podium' ? 'Khối Đế' : 'Tầm Hầm'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* DATA CONTAINER TABLE */}
        <div className="flex-1 overflow-y-auto max-h-[340px] border border-[#dee2e6] my-4 rounded">
          {isSummarized ? (
            /* TABULAR GROUPED VIEW (SUMMARIZED BY ZONE) */
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#f1f3f5] text-[#495057] uppercase text-[9px] font-bold tracking-wider border-b border-[#dee2e6]">
                  <th className="p-2 border-r border-[#dee2e6]">Phân khu Không gian</th>
                  <th className="p-2 border-r border-[#dee2e6] text-center">Bố trị tầng</th>
                  <th className="p-2 border-r border-[#dee2e6] text-right">GFA/tầng (m²)</th>
                  <th className="p-2 border-r border-[#dee2e6] text-right font-bold text-[#0056b3]">Tổng GFA phụ lục (m²)</th>
                  <th className="p-2 text-right font-bold text-[#2b8a3e]">Tổng NSA (m²)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dee2e6]">
                {groupedFloorsSummary.map((group, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 transition-colors">
                    <td className="p-2 border-r border-[#dee2e6]">
                      <div className="font-bold text-[#1a1a1a]">{group.title}</div>
                      <span className="text-[10px] text-[#6c757d]">{group.type}</span>
                    </td>
                    <td className="p-2 border-r border-[#dee2e6] text-center font-bold font-mono">
                      <span className="bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded text-[10px] border border-slate-200 whitespace-nowrap">
                        {group.range}
                      </span>
                    </td>
                    <td className="p-2 border-r border-[#dee2e6] text-right font-mono text-[#495057]">
                      {Math.round(group.avgGfa).toLocaleString()}
                    </td>
                    <td className="p-2 border-r border-[#dee2e6] text-right font-mono font-bold text-[#0056b3]">
                      {Math.round(group.totalGfa).toLocaleString()}
                    </td>
                    <td className="p-2 text-right font-mono font-bold text-[#2b8a3e]">
                      {group.totalNsa > 0 ? Math.round(group.totalNsa).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            /* TABULAR INDIVIDUAL FLOORS DETAIL LEDGER */
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#f1f3f5] text-[#495057] uppercase text-[9px] font-bold tracking-wider border-b border-[#dee2e6] sticky top-0 z-10 shadow-3xs">
                  <th className="p-2 border-r border-[#dee2e6]">Tầng</th>
                  <th className="p-2 border-r border-[#dee2e6] text-center">Cao độ tích lũy</th>
                  <th className="p-2 border-r border-[#dee2e6]">Mục đích sử dụng</th>
                  <th className="p-2 border-r border-[#dee2e6] text-right">Sàn GFA (m²)</th>
                  <th className="p-2 text-right font-bold text-[#2b8a3e]">Sàn NSA (m²)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dee2e6]">
                {filteredFloors.map((floor) => {
                  const isHovered = hoveredFloorId === floor.id;
                  let colorClass = 'hover:bg-slate-50/70';

                  if (isHovered) {
                    if (floor.type === 'tower') colorClass = 'bg-sky-50/80 font-bold';
                    else if (floor.type === 'podium') colorClass = 'bg-amber-50/80 font-bold';
                    else if (floor.type === 'basement') colorClass = 'bg-emerald-50/80 font-bold';
                    else if (floor.type === 'refuge') colorClass = 'bg-rose-50/80 font-bold';
                  } else {
                    if (floor.type === 'refuge') colorClass = 'bg-rose-50/20';
                    else if (floor.type === 'roof') colorClass = 'bg-slate-50/40 text-slate-500';
                  }

                  return (
                    <tr
                      key={floor.id}
                      className={`transition-colors border-b border-[#dee2e6] ${colorClass}`}
                      onMouseEnter={() => setHoveredFloorId(floor.id)}
                      onMouseLeave={() => setHoveredFloorId(null)}
                    >
                      <td className="p-2 border-r border-[#dee2e6] font-bold text-[#1a1a1a]">
                        <span className="flex items-center gap-1">
                          {floor.type === 'tower' && <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />}
                          {floor.type === 'podium' && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
                          {floor.type === 'basement' && <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shrink-0" />}
                          {floor.type === 'refuge' && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 animate-pulse" />}
                          {floor.label}
                        </span>
                      </td>
                      <td className="p-2 border-r border-[#dee2e6] text-center font-mono font-semibold">
                        <span className={`${floor.floorNumber > 0 ? 'text-[#0056b3]' : 'text-slate-400'}`}>
                          {floor.floorNumber > 0 
                            ? `+${floor.elevationBottom.toFixed(1)}m` 
                            : `${floor.elevationBottom.toFixed(1)}m`}
                        </span>
                      </td>
                      <td className="p-2 border-r border-[#dee2e6] text-slate-600 truncate max-w-[170px]" title={floor.usage}>
                        {floor.usage}
                      </td>
                      <td className="p-2 border-r border-[#dee2e6] text-right font-mono font-bold text-[#1a1a1a]">
                        {Math.round(floor.gfa).toLocaleString()}
                      </td>
                      <td className="p-2 text-right font-mono text-[#2b8a3e] font-semibold">
                        {floor.nsa > 0 ? Math.round(floor.nsa).toLocaleString() : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* SUMMARY / REGULATORY SANITY STATEMENT */}
        <div className="bg-[#f8f9fa] border border-[#dee2e6] p-3 text-[10.5px] leading-relaxed text-[#495057] space-y-1 rounded">
          <div className="font-bold flex items-center gap-1 text-[#1a1a1a] uppercase text-[9.5px] tracking-wide border-b border-[#dee2e6] pb-1 mb-1 shadow-3xs">
            <Layers className="w-3.5 h-3.5 text-[#0056b3]" />
            <span>Đối soát tổng mức không gian quy hoạch:</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            <div className="flex justify-between">
              <span>Tổng sàn thô nổi (Above ground GFA):</span>
              <strong className="font-mono text-[#1a1a1a]">{Math.round(aboveGFA).toLocaleString()} m²</strong>
            </div>
            <div className="flex justify-between">
              <span>Tổng sàn hầm kỹ thuật (Basement GFA):</span>
              <strong className="font-mono text-[#1a1a1a]">{Math.round(belowGFA).toLocaleString()} m²</strong>
            </div>
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Tổng thương phẩm ở (Residential NSA):</span>
              <strong className="font-mono text-[#2b8a3e]">{Math.round(totalResidentialNSA).toLocaleString()} m²</strong>
            </div>
            <div className="flex justify-between text-amber-700 font-medium">
              <span>Tổng thương mại đế (Commercial NSA):</span>
              <strong className="font-mono text-amber-800">{Math.round(totalCommercialNSA).toLocaleString()} m²</strong>
            </div>
          </div>
          <p className="text-[9.5px] text-[#6c757d] italic border-t border-[#dee2e6] pt-1 mt-1 leading-snug">
            * Diện tích thương phẩm căn hộ NSA tính theo hiệu suất sàn thô tháp là <strong>{input.efficiencyRate}%</strong>. Diện tích phụ thương mại khối đế được tự động chuẩn hoá bằng <strong>70%</strong> GFA đế để tối ưu quy hoạch sơ đồ FS gốc.
          </p>
        </div>

      </div>

    </div>
  );
}
