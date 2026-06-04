import React, { useState } from 'react';
import { Layers, PieChart as PieIcon, Info } from 'lucide-react';
import { FSInput, FSResult } from '../types';

interface AutoChartingProps {
  input: FSInput;
  result: FSResult;
  unitPrice: number;
}

export const AutoCharting: React.FC<AutoChartingProps> = ({ input, result, unitPrice }) => {
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);

  // Parse Massing GFA Data
  const basementGFA = Math.round(result.totalParkingAreaBasement);
  const podiumGFA = Math.round(result.podiumGFA);
  const towerGFA = Math.round(result.towerGFA);
  const totalModelGFA = basementGFA + podiumGFA + towerGFA;

  const basementPct = totalModelGFA > 0 ? (basementGFA / totalModelGFA) * 100 : 0;
  const podiumPct = totalModelGFA > 0 ? (podiumGFA / totalModelGFA) * 100 : 0;
  const towerPct = totalModelGFA > 0 ? (towerGFA / totalModelGFA) * 100 : 0;

  // Product Mix Setup
  interface MixSegment {
    name: string;
    ratioPct: number;
    area: number;
    color: string;
    description: string;
  }

  let productMixData: MixSegment[] = [];

  if (input.useDetailedMix && input.bedroomMix && input.bedroomMix.length > 0) {
    const totalMixRatio = input.bedroomMix.reduce((sum, item) => sum + item.ratio, 0) || 100;
    
    // Set color mapping for bedrooms
    const colorMap: Record<number, string> = {
      1: '#1c7ed6', // Blue
      2: '#12b886', // Emerald
      3: '#e19526', // Orange
      4: '#e03131', // Red
    };

    productMixData = input.bedroomMix.map(item => {
      const normalizedRatio = (item.ratio / totalMixRatio) * 100;
      const calculatedNSA = result.residentialNSA * (normalizedRatio / 100);
      return {
        name: `Căn ${item.bedrooms} PN`,
        ratioPct: normalizedRatio,
        area: calculatedNSA,
        color: colorMap[item.bedrooms] || '#748ffc',
        description: `Diện tích thông thủy trung bình: ${item.avgArea} m²`
      };
    });
  } else {
    // Fallback/standard market distribution (25% 1BR, 55% 2BR, 20% 3BR)
    productMixData = [
      {
        name: 'Căn 1 PN',
        ratioPct: 25,
        area: result.residentialNSA * 0.25,
        color: '#1c7ed6',
        description: 'Phù hợp đối tượng độc thân, gia đình trẻ'
      },
      {
        name: 'Căn 2 PN',
        ratioPct: 55,
        area: result.residentialNSA * 0.55,
        color: '#12b886',
        description: 'Dòng sản phẩm phổ biến, thanh khoản tốt nhất'
      },
      {
        name: 'Căn 3 PN',
        ratioPct: 20,
        area: result.residentialNSA * 0.20,
        color: '#e19526',
        description: 'Dành cho gia đình đa thế hệ, diện tích rộng'
      }
    ];
  }

  // Mathematics helper for Drawing SVG Pie-Chart coordinates
  const getCoordinatesForPercent = (percent: number) => {
    const x = Math.cos(2 * Math.PI * percent);
    const y = Math.sin(2 * Math.PI * percent);
    return [x, y];
  };

  // Safe accumulation for drawing pie wedges
  let accumulatedPercent = 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#dee2e6] border-b border-[#dee2e6]">
      
      {/* 1. MASSING DIAGRAM CARD */}
      <div className="bg-white p-5 flex flex-col justify-between h-full">
        <div>
          <div className="flex items-center justify-between text-[#6c757d] text-[10px] uppercase font-bold tracking-wider mb-4">
            <span className="flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#e03131]" />
              Biểu đồ khối GFA
            </span>
            <span className="font-mono text-slate-400">GFA Sàn thô</span>
          </div>
          
          <div className="flex flex-col gap-3">
            <p className="text-[11px] text-[#495057] leading-relaxed mb-1">
              Thể hiện sự phân bổ tỷ lệ diện tích sàn xây dựng thô đóng góp giữa phần ngầm và nổi của dự án.
            </p>

            {/* Column Proportions representation */}
            <div className="relative flex items-end gap-5 h-[150px] bg-slate-50 border border-slate-200/60 p-4 rounded-xs justify-center select-none">
              
              {/* Stacked Tower representation */}
              <div className="w-20 flex flex-col h-full justify-end border-r border-slate-200 pr-5">
                
                {/* Tower GFA Seg */}
                {towerPct > 0 && (
                  <div 
                    style={{ height: `${Math.max(15, towerPct * 0.9)}%` }}
                    className="bg-sky-500 hover:bg-sky-600 transition-colors flex items-center justify-center text-white font-mono text-[9px] font-bold text-center border-b border-white select-none relative group"
                    title={`Khối tháp căn hộ: ${towerGFA.toLocaleString()} m² (${towerPct.toFixed(1)}%)`}
                  >
                    Tháp
                    <span className="absolute left-full ml-2 bg-slate-900 text-white text-[9px] p-1.5 rounded-sm whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-30 font-semibold shadow-md">
                      Tháp: {towerGFA.toLocaleString()} m² ({towerPct.toFixed(1)}%)
                    </span>
                  </div>
                )}

                {/* Podium GFA Seg */}
                {podiumPct > 0 && (
                  <div 
                    style={{ height: `${Math.max(15, podiumPct * 0.9)}%` }}
                    className="bg-amber-500 hover:bg-amber-600 transition-colors flex items-center justify-center text-white font-mono text-[9px] font-bold text-center border-b border-white select-none relative group"
                    title={`Khối đế thương mại: ${podiumGFA.toLocaleString()} m² (${podiumPct.toFixed(1)}%)`}
                  >
                    Đế
                    <span className="absolute left-full ml-2 bg-slate-900 text-white text-[9px] p-1.5 rounded-sm whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-30 font-semibold shadow-md">
                      Khối đế: {podiumGFA.toLocaleString()} m² ({podiumPct.toFixed(1)}%)
                    </span>
                  </div>
                )}

                {/* Basement GFA Seg */}
                {basementPct > 0 && (
                  <div 
                    style={{ height: `${Math.max(15, basementPct * 0.9)}%` }}
                    className="bg-zinc-400 hover:bg-zinc-500 transition-colors flex items-center justify-center text-white font-mono text-[9px] font-bold text-center select-none relative group"
                    title={`Tầng hầm đỗ xe: ${basementGFA.toLocaleString()} m² (${basementPct.toFixed(1)}%)`}
                  >
                    Hầm
                    <span className="absolute left-full ml-2 bg-slate-900 text-white text-[9px] p-1.5 rounded-sm whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-30 font-semibold shadow-md">
                      Hầm xe: {basementGFA.toLocaleString()} m² ({basementPct.toFixed(1)}%)
                    </span>
                  </div>
                )}

              </div>

              {/* Horizontal Breakdown Bars and detailed metrics */}
              <div className="flex-1 flex flex-col justify-center gap-1.5 text-[10px]">
                {/* Item 1: Tower */}
                <div className="flex flex-col">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                      Khối tháp căn hộ (Sky)
                    </span>
                    <span className="font-mono text-slate-950 font-bold">{towerGFA.toLocaleString()} m² ({towerPct.toFixed(1)}%)</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div style={{ width: `${towerPct}%` }} className="bg-sky-500 h-full rounded-full" />
                  </div>
                </div>

                {/* Item 2: Podium */}
                <div className="flex flex-col">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                      Đế thương mại (Commercial)
                    </span>
                    <span className="font-mono text-slate-950 font-bold">{podiumGFA.toLocaleString()} m² ({podiumPct.toFixed(1)}%)</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div style={{ width: `${podiumPct}%` }} className="bg-amber-500 h-full rounded-full" />
                  </div>
                </div>

                {/* Item 3: Basement */}
                <div className="flex flex-col">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-400"></span>
                      Tầng hầm đỗ xe (Basement)
                    </span>
                    <span className="font-mono text-slate-950 font-bold">{basementGFA.toLocaleString()} m² ({basementPct.toFixed(1)}%)</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div style={{ width: `${basementPct}%` }} className="bg-zinc-400 h-full rounded-full" />
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
        <div className="text-[9px] text-[#868e96] border-t border-slate-100 pt-3 mt-3 flex items-center gap-1 font-medium">
          <Info className="w-3.5 h-3.5 text-[#339af0] flex-shrink-0" />
          <span>Tổng quy mô khối tích mô hình: {totalModelGFA.toLocaleString()} m² sàn thô.</span>
        </div>
      </div>

      {/* 2. PRODUCT MIX PIE CHART CARD */}
      <div className="bg-white p-5 flex flex-col justify-between h-full">
        <div>
          <div className="flex items-center justify-between text-[#6c757d] text-[10px] uppercase font-bold tracking-wider mb-4">
            <span className="flex items-center gap-1">
              <PieIcon className="w-3.5 h-3.5 text-[#1c7ed6]" />
              Cơ Cấu Sản Phẩm Căn Hộ (Product Mix)
            </span>
            <span className="font-mono text-slate-400">Tỷ lệ theo diện tích NSA</span>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-[11px] text-[#495057] leading-relaxed mb-1">
              Phân rã sản phẩm thương phẩm NSA: <strong>{Math.round(result.residentialNSA).toLocaleString()} m²</strong> ({result.totalApartments} căn).
            </p>

            <div className="relative flex flex-col sm:flex-row items-center gap-6 h-auto sm:h-[150px] bg-slate-50 border border-slate-200/60 p-3 rounded-xs select-none">
              
              {/* Dynamic SVG Pie Chart */}
              <div className="relative w-28 h-28 flex-shrink-0">
                <svg viewBox="-1 -1 2 2" className="transform -rotate-90 w-full h-full select-none">
                  {productMixData.map((segment, idx) => {
                    const [startX, startY] = getCoordinatesForPercent(accumulatedPercent);
                    
                    const pctShift = segment.ratioPct / 100;
                    accumulatedPercent += pctShift;
                    
                    const [endX, endY] = getCoordinatesForPercent(accumulatedPercent);
                    const largeArcFlag = pctShift > 0.5 ? 1 : 0;
                    
                    // Create path data for pie wedge
                    const pathData = [
                      `M 0 0`,
                      `L ${startX} ${startY}`,
                      `A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY}`,
                      `Z`
                    ].join(' ');

                    const isHovered = hoveredSegment === segment.name;

                    return (
                      <path
                        key={idx}
                        d={pathData}
                        fill={segment.color}
                        opacity={hoveredSegment === null ? 1 : isHovered ? 1 : 0.4}
                        onMouseEnter={() => setHoveredSegment(segment.name)}
                        onMouseLeave={() => setHoveredSegment(null)}
                        className="transition-all duration-200 cursor-pointer hover:transform hover:scale-105"
                        style={{ transformOrigin: '0px 0px' }}
                      />
                    );
                  })}
                </svg>
                
                {/* Visual Circle overlay for Donut pattern */}
                <div className="absolute inset-0 m-auto w-10 h-10 bg-slate-50 rounded-full border border-slate-200 flex items-center justify-center text-[10px] font-mono font-extrabold text-[#1a1a1a]">
                  NSA
                </div>
              </div>

              {/* Dynamic Legend with Interactive Hover support */}
              <div className="flex-1 flex flex-col justify-center gap-1.5 text-[10px] w-full">
                {productMixData.map((segment, idx) => {
                  const isHovered = hoveredSegment === segment.name;
                  return (
                    <div 
                      key={idx}
                      className={`flex flex-col p-1.5 rounded-sm transition-all border ${isHovered ? 'bg-white border-slate-300 shadow-xs' : 'border-transparent'}`}
                      onMouseEnter={() => setHoveredSegment(segment.name)}
                      onMouseLeave={() => setHoveredSegment(null)}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <span style={{ backgroundColor: segment.color }} className="w-2.5 h-2.5 rounded-sm block flex-shrink-0" />
                          {segment.name}
                        </span>
                        <span className="font-mono text-slate-900 font-bold">{segment.ratioPct.toFixed(0)}% / {Math.round(segment.area).toLocaleString()} m²</span>
                      </div>
                      {isHovered && (
                        <p className="text-[9px] text-slate-500 mt-1 leading-snug">
                          {segment.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

            </div>
          </div>
        </div>
        <div className="text-[9px] text-[#868e96] border-t border-slate-100 pt-3 mt-3 flex items-center gap-1 font-medium">
          <Info className="w-3.5 h-3.5 text-[#339af0] flex-shrink-0" />
          <span>Cách phân bổ này {input.useDetailedMix ? "áp dụng từ thiết lập mix riêng" : "dựa trên phân phối căn thương phẩm thực tế"}.</span>
        </div>
      </div>

    </div>
  );
};
