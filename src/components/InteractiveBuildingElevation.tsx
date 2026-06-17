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
import { calculateQCVNDensity } from '../utils/qcvn';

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
  const [viewMode, setViewMode] = useState<'elevation' | 'trendline'>('elevation');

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

    // 2. TOWER FLOORS (Căn hộ & Thương mại tháp)
    // If building is high-rise (e.g. above 25 floors or total height > 80m), we designate a mid tower floor as refuge/mechanical (Tầng lánh nạn)
    // Vietnam standard QCVN 06:2022/BXD: High rise above 100m needs a dedicated refuge floor (Tầng lánh nạn) every 30-40 floors
    const refugeFloorNum = totalAboveHeight > 80 && numTowerFloors > 20 
      ? numPodiumFloors + Math.round(numTowerFloors * 0.5) 
      : -1;

    const towerCommFloors = result.towerCommercialFloorsActual !== undefined 
      ? result.towerCommercialFloorsActual 
      : (input.towerCommercialFloors || 0);

    for (let i = numTowerFloors; i >= 1; i--) {
      const activeFloorNum = numPodiumFloors + i;
      const elBottom = (numPodiumFloors * podiumHeight) + ((i - 1) * towerHeight);
      const elTop = elBottom + towerHeight;

      // Check if this tower floor is commercial
      const isTowerCommercial = i <= towerCommFloors;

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
      } else if (isTowerCommercial) {
        list.push({
          id: `floor-${activeFloorNum}`,
          floorNumber: activeFloorNum,
          label: `Tầng ${activeFloorNum}`,
          type: 'tower',
          usage: `Thương mại - Văn phòng Khối Tháp (Tower Commercial / Office)`,
          gfa: typicalTowerGFA,
          nsa: typicalTowerGFA * commEfficiency,
          height: towerHeight,
          elevationBottom: elBottom,
          elevationTop: elTop,
          density: towerDensityActual,
          isCommercial: true,
        } as any);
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

    // Tower Residential group
    const towerResiOnly = floorsData.filter(f => f.type === 'tower' && !(f as any).isCommercial);
    if (towerResiOnly.length > 0) {
      groups.push({
        title: 'Phân khu Khối tháp Căn hộ Ở',
        range: `Tầng ${towerResiOnly[towerResiOnly.length - 1].floorNumber} - Tầng ${towerResiOnly[0].floorNumber}`,
        qty: towerResiOnly.length,
        type: 'Chung cư cao cấp / Ở',
        avgGfa: typicalTowerGFA,
        avgNsa: typicalTowerGFA * residEfficiency,
        totalGfa: towerResiOnly.reduce((sum, f) => sum + f.gfa, 0),
        totalNsa: towerResiOnly.reduce((sum, f) => sum + f.nsa, 0),
        height: towerHeight,
        elevation: `+${towerResiOnly[towerResiOnly.length - 1].elevationBottom.toFixed(1)}m đến +${towerResiOnly[0].elevationTop.toFixed(1)}m`,
        color: 'bg-sky-500/10 text-sky-700 border-sky-200'
      });
    }

    // Tower Commercial group
    const towerCommOnly = floorsData.filter(f => f.type === 'tower' && (f as any).isCommercial);
    if (towerCommOnly.length > 0) {
      groups.push({
        title: 'Phân khu Khối tháp Thương mại / Văn phòng',
        range: `Tầng ${towerCommOnly[towerCommOnly.length - 1].floorNumber} - Tầng ${towerCommOnly[0].floorNumber}`,
        qty: towerCommOnly.length,
        type: 'Thương mại - Retail - Văn phòng Tháp',
        avgGfa: typicalTowerGFA,
        avgNsa: typicalTowerGFA * commEfficiency,
        totalGfa: towerCommOnly.reduce((sum, f) => sum + f.gfa, 0),
        totalNsa: towerCommOnly.reduce((sum, f) => sum + f.nsa, 0),
        height: towerHeight,
        elevation: `+${towerCommOnly[towerCommOnly.length - 1].elevationBottom.toFixed(1)}m đến +${towerCommOnly[0].elevationTop.toFixed(1)}m`,
        color: 'bg-indigo-500/10 text-indigo-700 border-indigo-200'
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

  // Compute trendline parameters (Y1: Max QCVN tower density, Y2: overall Above Ground GFA Efficiency) for tower height 10 to 60 floors
  const trendlineData = useMemo(() => {
    const points = [];
    const maxPodiumDenseLimit = result.maxPodiumDensityLimit || 40;
    
    for (let tf = 10; tf <= 60; tf++) {
      const totalHeight = (input.podiumFloors * input.podiumFloorHeight) + (tf * input.towerFloorHeight);
      const qcvnDense = calculateQCVNDensity(input.landArea, totalHeight, input.projectType);
      const maxTowerDensity = qcvnDense.density;
      
      const clampedTowerDensity = Math.min(input.towerDensityProposed, maxTowerDensity);
      
      const singlePodiumGFA = input.landArea * (Math.min(input.podiumDensityProposed, maxPodiumDenseLimit) / 100);
      const podiumGFA = singlePodiumGFA * input.podiumFloors;
      const typicalTowerGFAVal = input.landArea * (clampedTowerDensity / 100);
      const towerGFAVal = typicalTowerGFAVal * tf;
      const totalAboveGFAVal = podiumGFA + towerGFAVal;
      
      const hasRefugeVal = totalHeight > 80 && tf > 20;
      
      const residentialNSAVal = typicalTowerGFAVal * (tf - (hasRefugeVal ? 1 : 0)) * (input.efficiencyRate / 100);
      const commercialNSAVal = podiumGFA * 0.70;
      const totalNSAVal = residentialNSAVal + commercialNSAVal;
      
      const gfaEfficiencyVal = totalAboveGFAVal > 0 ? (totalNSAVal / totalAboveGFAVal) * 100 : 0;
      
      points.push({
        towerFloors: tf,
        totalHeight,
        maxTowerDensity,
        gfaEfficiency: gfaEfficiencyVal,
        hasRefuge: hasRefugeVal
      });
    }
    return points;
  }, [
    input.landArea,
    input.projectType,
    input.podiumFloors,
    input.podiumFloorHeight,
    input.towerFloorHeight,
    input.towerDensityProposed,
    input.podiumDensityProposed,
    result.maxPodiumDensityLimit,
    input.efficiencyRate
  ]);

  const currentPoint = useMemo(() => {
    const tf = input.towerFloors;
    const maxPodiumDenseLimit = result.maxPodiumDensityLimit || 40;
    const totalHeight = (input.podiumFloors * input.podiumFloorHeight) + (tf * input.towerFloorHeight);
    const qcvnDense = calculateQCVNDensity(input.landArea, totalHeight, input.projectType);
    const maxTowerDensity = qcvnDense.density;
    
    const clampedTowerDensity = Math.min(input.towerDensityProposed, maxTowerDensity);
    
    const singlePodiumGFA = input.landArea * (Math.min(input.podiumDensityProposed, maxPodiumDenseLimit) / 100);
    const podiumGFA = singlePodiumGFA * input.podiumFloors;
    const typicalTowerGFAVal = input.landArea * (clampedTowerDensity / 100);
    const towerGFAVal = typicalTowerGFAVal * tf;
    const totalAboveGFAVal = podiumGFA + towerGFAVal;
    
    const hasRefugeVal = totalHeight > 80 && tf > 20;
    
    const residentialNSAVal = typicalTowerGFAVal * (tf - (hasRefugeVal ? 1 : 0)) * (input.efficiencyRate / 100);
    const commercialNSAVal = podiumGFA * 0.70;
    const totalNSAVal = residentialNSAVal + commercialNSAVal;
    
    const gfaEfficiencyVal = totalAboveGFAVal > 0 ? (totalNSAVal / totalAboveGFAVal) * 100 : 0;
    
    return {
      towerFloors: tf,
      totalHeight,
      maxTowerDensity,
      gfaEfficiency: gfaEfficiencyVal,
      hasRefuge: hasRefugeVal
    };
  }, [
    input.landArea,
    input.projectType,
    input.podiumFloors,
    input.podiumFloorHeight,
    input.towerFloors,
    input.towerFloorHeight,
    input.towerDensityProposed,
    input.podiumDensityProposed,
    result.maxPodiumDensityLimit,
    input.efficiencyRate
  ]);

  // SVG drawing dimensions & bounding calculations
  const getXCoord = (floors: number) => 40 + ((floors - 10) / (60 - 10)) * (360 - 40);
  const getY1Coord = (dens: number) => 200 - ((dens - 10) / (70 - 10)) * (200 - 20);
  const getY2Coord = (eff: number) => 200 - ((eff - 50) / (85 - 50)) * (200 - 20);

  const dDensity = useMemo(() => {
    return trendlineData.map((pt, index) => {
      const x = getXCoord(pt.towerFloors);
      const y = getY1Coord(pt.maxTowerDensity);
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
    }).join(' ');
  }, [trendlineData]);

  const dEfficiency = useMemo(() => {
    return trendlineData.map((pt, index) => {
      const x = getXCoord(pt.towerFloors);
      const y = getY2Coord(pt.gfaEfficiency);
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
    }).join(' ');
  }, [trendlineData]);

  // Max dimension calculations to scale the viewport proportionately
  // Find extreme heights
  const minElevation = floorsData.length > 0 ? floorsData[floorsData.length - 1].elevationBottom : -10;
  const maxElevation = floorsData.length > 0 ? floorsData[0].elevationTop : 100;
  const buildingHeightSpan = maxElevation - minElevation;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full items-stretch">
      
      {/* COLUMN 1: PROPORTIONAL 2D ELEVATION DISPLAY MODEL (S_đế vs S_tháp) */}
      <div className="lg:col-span-4 bg-[#0f172a] rounded-lg border border-[#1e293b] p-5 flex flex-col justify-between relative shadow-xl min-h-[460px]">
        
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

        {/* VIEW MODE REGULATOR TABS */}
        <div className="flex bg-slate-900/90 p-1 border border-slate-800 rounded-md mb-3 select-none">
          <button 
            type="button"
            onClick={() => setViewMode('elevation')}
            className={`flex-1 py-1.5 text-[10px] font-extrabold text-center uppercase tracking-wider rounded transition-all cursor-pointer ${viewMode === 'elevation' ? 'bg-[#0056b3] text-white shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
          >
            🏢 Mô hình Mặt đứng
          </button>
          <button 
            type="button"
            onClick={() => setViewMode('trendline')}
            className={`flex-1 py-1.5 text-[10px] font-extrabold text-center uppercase tracking-wider rounded transition-all cursor-pointer ${viewMode === 'trendline' ? 'bg-[#0056b3] text-white shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
          >
            📈 Xu hướng QCVN &amp; Sàn
          </button>
        </div>

        {viewMode === 'elevation' ? (
          /* PROPORTIONAL SCHEMATIC DRAWING VIEWER */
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
                    if ((floor as any).isCommercial) {
                      bgStyleColorClass = isHovered 
                        ? 'bg-indigo-400/95 shadow-md shadow-indigo-500/15' 
                        : 'bg-indigo-600/65';
                      borderStyleClass = isHovered ? 'border-indigo-300' : 'border-indigo-700/60';
                    } else {
                      bgStyleColorClass = isHovered 
                        ? 'bg-sky-400/95 shadow-md shadow-sky-500/15' 
                        : 'bg-sky-600/65';
                      borderStyleClass = isHovered ? 'border-sky-300' : 'border-sky-700/60';
                    }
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
                        margin: '0.5px 0', // Subtle joint gap line
                        transition: 'width 600ms cubic-bezier(0.16, 1, 0.3, 1), height 600ms cubic-bezier(0.16, 1, 0.3, 1), background-color 150ms ease, border-color 150ms ease'
                      }}
                      className={`cursor-pointer border-t border-x ${borderStyleClass} ${bgStyleColorClass} flex items-center justify-center relative group`}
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
        ) : (
          /* DYNAMIC TRENDLINE OVERLAY VIEWER */
          <div className="flex-1 flex flex-col justify-between relative p-4 select-none bg-slate-950/90 rounded border border-slate-900 min-h-[300px]">
            {/* Chart Title and Quick Metric */}
            <div className="flex justify-between items-center text-[10px] text-slate-300 font-medium select-none border-b border-slate-800/60 pb-1.5 mb-2 shrink-0">
              <span className="font-sans font-bold flex items-center gap-1"><Layers className="w-3.5 h-3.5 text-emerald-400" /> QUAN HỆ MẬT ĐỘ THÁP &amp; HIỆU SUẤT SÀN (GFA)</span>
              <span className="font-mono text-[9px] bg-sky-500/10 text-sky-400 px-1 py-0.2 rounded border border-sky-500/20">Biên độ: 10T - 60T</span>
            </div>

            {/* SVG Plot */}
            <div className="flex-1 w-full relative">
              <svg viewBox="0 0 400 220" className="w-full h-full text-slate-400" preserveAspectRatio="none">
                {/* Defs for gradients */}
                <defs>
                  <linearGradient id="densGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="effGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22c55e" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#22c55e" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Grid Lines */}
                <line x1="40" y1="20" x2="360" y2="20" stroke="#1e293b" strokeWidth="1" />
                <line x1="40" y1="65" x2="360" y2="65" stroke="#1e293b" strokeWidth="1" />
                <line x1="40" y1="110" x2="360" y2="110" stroke="#1e293b" strokeWidth="1" />
                <line x1="40" y1="155" x2="360" y2="155" stroke="#1e293b" strokeWidth="1" />
                <line x1="40" y1="200" x2="360" y2="200" stroke="#334155" strokeWidth="1" />

                {/* X Axis Vertical Grid Lines (every 10 floors) */}
                {[10, 20, 30, 40, 50, 60].map(val => (
                  <line 
                    key={val}
                    x1={getXCoord(val)} 
                    y1="20" 
                    x2={getXCoord(val)} 
                    y2="200" 
                    stroke="#1e293b" 
                    strokeWidth="1" 
                    strokeDasharray="2,2" 
                  />
                ))}

                {/* Vietnam PCCC QCVN 06 Refuge Trigger Strip (when Height > 80m and Floors > 20, usually >= 21 floors) */}
                <rect 
                  x={getXCoord(21)} 
                  y="20" 
                  width={Math.max(0, 360 - getXCoord(21))} 
                  height="180" 
                  fill="#ef4444" 
                  fillOpacity="0.05" 
                  className="transition-all"
                />
                <line 
                  x1={getXCoord(21)} 
                  y1="20" 
                  x2={getXCoord(21)} 
                  y2="200" 
                  stroke="#ef4444" 
                  strokeWidth="1.2" 
                  strokeDasharray="3,3" 
                />
                
                {/* SVG trend lines */}
                {/* Fill area under max density */}
                <path 
                  d={`${dDensity} L ${getXCoord(60)} 200 L 40 200 Z`}
                  fill="url(#densGrad)"
                />
                {/* Draw max density line */}
                <path 
                  d={dDensity} 
                  fill="none" 
                  stroke="#38bdf8" 
                  strokeWidth="2.5" 
                  strokeLinecap="round"
                />
                
                {/* Fill area under efficiency */}
                <path 
                  d={`${dEfficiency} L ${getXCoord(60)} 200 L 40 200 Z`}
                  fill="url(#effGrad)"
                />
                {/* Draw GFA efficiency line */}
                <path 
                  d={dEfficiency} 
                  fill="none" 
                  stroke="#22c55e" 
                  strokeWidth="2.5" 
                  strokeLinecap="round"
                />

                {/* X Axis labels */}
                {[10, 20, 30, 40, 50, 60].map(val => (
                  <text 
                    key={val}
                    x={getXCoord(val)} 
                    y="214" 
                    fill="#94a3b8" 
                    fontSize="8.5" 
                    fontFamily="monospace"
                    textAnchor="middle"
                    fontWeight="bold"
                  >
                    {val}T
                  </text>
                ))}

                {/* Y Axis Left labels (Density Limit 10% - 70%) */}
                {[10, 25, 40, 55, 70].map(val => (
                  <text 
                    key={val}
                    x="35" 
                    y={getY1Coord(val) + 3} 
                    fill="#38bdf8" 
                    fontSize="8.5" 
                    fontFamily="monospace"
                    textAnchor="end"
                    fontWeight="bold"
                  >
                    {val}%
                  </text>
                ))}

                {/* Y Axis Right labels (GFA Efficiency 50% - 85%) */}
                {[50, 60, 70, 80, 85].map(val => (
                  <text 
                    key={val}
                    x="365" 
                    y={getY2Coord(val) + 3} 
                    fill="#22c55e" 
                    fontSize="8.5" 
                    fontFamily="monospace"
                    textAnchor="start"
                    fontWeight="bold"
                  >
                    {val}%
                  </text>
                ))}

                {/* Refuge/Technical note overlay on chart */}
                <text 
                  x={getXCoord(21) + 4} 
                  y="30" 
                  fill="#f87171" 
                  fontSize="8" 
                  fontWeight="bold"
                  fontFamily="sans-serif"
                >
                  ⚠️ Điểm gãy QCVN 06 (&gt;80m)
                </text>

                {/* Current Active User Position Cursor (Dashed Yellow Tracker) */}
                <line 
                  x1={getXCoord(input.towerFloors)} 
                  y1="20" 
                  x2={input.towerFloors > 60 ? getXCoord(60) : (input.towerFloors < 10 ? getXCoord(10) : getXCoord(input.towerFloors))} 
                  y2="200" 
                  stroke="#facc15" 
                  strokeWidth="1.5" 
                  strokeDasharray="4,4" 
                />
                
                {/* Active intersecting bullets */}
                <circle 
                  cx={input.towerFloors > 60 ? getXCoord(60) : (input.towerFloors < 10 ? getXCoord(10) : getXCoord(input.towerFloors))} 
                  cy={getY1Coord(currentPoint.maxTowerDensity)} 
                  r="5.5" 
                  fill="#0ea5e9" 
                  stroke="#ffffff" 
                  strokeWidth="1.5" 
                />
                <circle 
                  cx={input.towerFloors > 60 ? getXCoord(60) : (input.towerFloors < 10 ? getXCoord(10) : getXCoord(input.towerFloors))} 
                  cy={getY2Coord(currentPoint.gfaEfficiency)} 
                  r="5.5" 
                  fill="#16a34a" 
                  stroke="#ffffff" 
                  strokeWidth="1.5" 
                />
              </svg>
            </div>

            {/* Micro Legenda Indicator */}
            <div className="flex justify-between items-center bg-slate-900 border border-slate-800 p-2 text-[9px] rounded select-none shrink-0 mt-2 gap-2 text-slate-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2.5 h-1 bg-[#38bdf8] rounded inline-block" />
                <span className="truncate">Trần mật độ tháp (%)</span>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2.5 h-1 bg-[#22c55e] rounded inline-block" />
                <span className="truncate">Hiệu suất sàn NSA/GFA (%)</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block animate-pulse" />
                <span className="font-bold text-yellow-300 whitespace-nowrap">Hiện tại: {input.towerFloors}T ({currentPoint.totalHeight.toFixed(0)}m)</span>
              </div>
            </div>
          </div>
        )}

        {/* DYNAMIC SELECTED FLOOR DETAIL BOX AT BOTTOM */}
        <div className="mt-4 bg-[#1e293b]/70 border border-slate-800 rounded p-3 select-none h-[128px] flex flex-col justify-between">
          {viewMode === 'trendline' ? (
            <div className="space-y-1 w-full text-left">
              <div className="flex justify-between items-center border-b border-slate-800/80 pb-1">
                <span className="flex items-center gap-1.5 font-bold text-xs text-sky-400">
                  <Layers className="w-3.5 h-3.5 text-indigo-450" />
                  Hiệu quả Quy hoạch ở {input.towerFloors} Tầng Tháp
                </span>
                <span className="font-mono text-[9px] bg-indigo-500/20 text-sky-300 px-1.5 py-0.5 rounded border border-indigo-500/20 shrink-0">
                  Phân tích FS
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px] text-slate-300 mt-1">
                <div>Trần mật độ tháp: <strong className="text-white font-mono text-sky-400">{currentPoint.maxTowerDensity.toFixed(1)}%</strong></div>
                <div>Hiệu suất sàn thô: <strong className="text-white font-mono text-emerald-400">{currentPoint.gfaEfficiency.toFixed(1)}%</strong></div>
                <div className="col-span-2 text-slate-450 border-t border-slate-800/30 pt-1 mt-0.5 leading-snug text-[9px] text-slate-400 whitespace-normal">
                  {currentPoint.hasRefuge ? (
                    <span className="text-rose-400">* Đã kích hoạt 1 Tầng Lánh nạn QCVN 06 (Cao &gt;80m &amp; &gt;20 Tầng) làm giảm nhẹ hiệu suất GFA thương phẩm (-1 tầng không doanh thu).</span>
                  ) : (
                    <span className="text-emerald-400 font-medium">* Chưa kích hoạt tầng lánh nạn do công trình &lt;80m cao trần. Tối ưu tối đa diện tích hiệu dụng thương phẩm.</span>
                  )}
                </div>
              </div>
            </div>
          ) : hoveredFloorId ? (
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
                      {selectedItem.type === 'tower' && (
                        (selectedItem as any).isCommercial ? (
                          <Briefcase className="w-3.5 h-3.5 text-indigo-400" />
                        ) : (
                          <Layers className="w-3.5 h-3.5 text-sky-400" />
                        )
                      )}
                      {selectedItem.label}
                    </span>
                    <span className="font-mono text-[9px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700 shrink-0">
                      Cốt: {selectedItem.elevationBottom.toFixed(1)}m đến {selectedItem.elevationTop.toFixed(1)}m
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                    <div>Mật độ XD: <strong className="text-white font-mono">{selectedItem.density.toFixed(1)}%</strong></div>
                    <div>Chiều cao: <strong className="text-white font-mono">{selectedItem.height.toFixed(1)}m</strong></div>
                    <div className={`col-span-2 border-t border-slate-800/30 pt-0.5 mt-0.5 truncate text-[10.5px] ${(selectedItem as any).isCommercial ? 'text-indigo-400' : 'text-sky-400'}`}>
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
              <span className="max-w-[210px] md:max-w-xs leading-normal">Di chuột hoặc chạm vào từng tầng ở mô hình để xem cụ thể m² GFA, diện tích thương phẩm NSA &amp; Cao độ kỹ thuật.</span>
            </div>
          )}
        </div>

      </div>

      {/* COLUMN 2: FULL SPATIAL LEDGER PAGE (CHIA DIÊN TÍCH KHÔNG GIAN) */}
      <div className="lg:col-span-8 bg-white rounded-lg border border-[#dee2e6] p-5 flex flex-col justify-between shadow-xs">
        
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
                    if (floor.type === 'tower') {
                      colorClass = (floor as any).isCommercial 
                        ? 'bg-indigo-50/80 font-bold' 
                        : 'bg-sky-50/80 font-bold';
                    }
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
                          {floor.type === 'tower' && (
                            (floor as any).isCommercial ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                            ) : (
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                            )
                          )}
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
