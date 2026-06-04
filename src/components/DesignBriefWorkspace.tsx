import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  Clipboard, 
  Check, 
  Download, 
  Globe2, 
  Building2, 
  Layers, 
  Utensils, 
  ShieldAlert, 
  CheckCircle,
  Percent,
  Compass
} from 'lucide-react';
import { FSInput, FSResult } from '../types';

interface DesignBriefWorkspaceProps {
  input: FSInput;
  result: FSResult;
}

export default function DesignBriefWorkspace({ input, result }: DesignBriefWorkspaceProps) {
  // Calculate FAR locally
  const totalFAR = result.totalGFA / input.landArea;

  // Client state
  const [developer, setDeveloper] = useState<string>('Tập đoàn Bất động sản Việt Nam');
  const [designStyle, setDesignStyle] = useState<'luxury' | 'modern' | 'green' | 'premium'>('modern');
  const [lang, setLang] = useState<'bilingual' | 'vietnamese' | 'english'>('bilingual');
  const [copiedBrief, setCopiedBrief] = useState<boolean>(false);
  const [copiedExcel, setCopiedExcel] = useState<boolean>(false);

  // Generate Design Brief Excel (TSV) format
  const generateExcelTSV = () => {
    const tsvLines = [
      ['CHỈ TIÊU QUY HOẠCH & THIẾT KẾ CƠ SỞ (DESIGN BRIEF)', 'THÔNG SỐ GIÁ TRỊ (VALUE)', 'ĐƠN VỊ (UNIT)', 'CĂN CỨ PHÁP LÝ / GHI CHÚ (REGULATORY BASE / NOTE)'],
      ['Tên dự án (Project Name)', input.projectName, 'string', 'FS Draft Planner Project'],
      ['Chủ đầu tư (Developer)', developer, 'string', 'Thông tin đầu vào Ban Giám Đốc'],
      ['Địa điểm quy hoạch (Locality)', input.locality.toUpperCase(), 'Region', 'QCVN 01:2021/BXD'],
      ['Diện tích khu đất (Land Area)', Math.round(input.landArea), 'm²', 'Diện tích sổ đỏ / Bản đồ địa chính'],
      ['Loại hình quy hoạch (Project Type)', input.projectType === 'chung_cu' ? 'Chung cư cao tầng (Apartments)' : 'Hỗn hợp thương mại (Mixed-use)', 'Category', 'Phân loại công trình QCVN 01:2021'],
      ['Tổng số lượng căn hộ (Total Apartments)', result.totalApartments, 'căn (units)', 'Tính theo NSA / S_thông_thủy trung bình'],
      ['Diện tích căn hộ trung bình (Avg Unit Net Area)', input.avgApartmentArea, 'm²', 'Diện tích sử dụng thông thủy trung bình'],
      ['Dân số quy đổi (Resident Population)', result.totalPopulation, 'người (persons)', `QCVN 04:2021/BXD (~${input.locality === 'tphcm' ? '3.5' : '3.5'} người/căn)`],
      
      ['--- CHỈ TIÊU KIẾN TRÚC (ARCHITECTURAL PARAMETERS) ---', '', '', ''],
      ['Hệ số sử dụng đất (FAR)', totalFAR.toFixed(2), 'lần (x)', `Mục tiêu FAR thiết kế khống chế`],
      ['Mật độ xây dựng khối đế (Podium Building Coverage)', `${input.podiumDensityProposed}%`, '%', `QCVN giới hạn: ${result.maxPodiumDensityLimit}% (Podium height: ${input.podiumFloors} floors)`],
      ['Mật độ xây dựng khối tháp (Tower Building Coverage)', `${input.towerDensityProposed}%`, '%', `QCVN nội suy tối đa: ${result.interpolatedMaxDensity}% (Tower height: ${input.towerFloors} floors)`],
      ['Số tầng khối đế (Podium Floors)', input.podiumFloors, 'tầng (floors)', `${input.podiumFloors > 0 ? 'Thương mại dịch vụ & Tiện ích chung' : 'Không có khối đế'}`],
      ['Số tầng khối tháp (Tower Floors)', input.towerFloors, 'tầng (floors)', `Tối đa hóa tầng tháp xây dựng`],
      ['Tổng số tầng cao (Total Floors)', input.podiumFloors + input.towerFloors, 'tầng (floors)', 'Móng tháp chịu lực tổng'],
      ['Tổng diện tích sàn GFA (Total GFA)', Math.round(result.totalGFA).toLocaleString(), 'm²', 'Bao gồm đế, tháp (Trừ hầm & mái)'],
      ['Trong đó GFA khối tháp ở (Tower Residential GFA)', Math.round(result.towerGFA).toLocaleString(), 'm²', 'Sàn thọ tháp xây dựng'],
      ['Diện tích thương phẩm NSA (Net Sellable Area)', Math.round(result.residentialNSA).toLocaleString(), 'm²', `Hệ số hiệu dùng thiết kế đạt: ${input.efficiencyRate}%`],
      ['Chiều cao tạm tính (Estimated Height)', (input.podiumFloors * 4.5 + input.towerFloors * 3.2).toFixed(1), 'm', 'Đế cao 4.5m/tầng, Tháp cao 3.2m/tầng'],
      
      ['--- GIAO THÔNG TĨNH & TẦNG HẦM (BASEMENT & STATIC TRAFFIC) ---', '', '', ''],
      ['Mật độ xây dựng hầm (Basement Coverage)', `${input.basementDensity}%`, '%', 'Cấp phép tối đa diện tích lô đất'],
      ['Diện tích đỗ xe ô tô tối thiểu (Min Car Parking S)', Math.round(result.requiredCarArea).toLocaleString(), 'm²', 'Yêu cầu QCVN 04:2021 (20m²/100m² sử dụng căn hộ)'],
      ['Diện tích đỗ xe máy tối thiểu (Min Motorbike S)', Math.round(result.requiredMotorbikeArea).toLocaleString(), 'm²', 'Yêu cầu QCVN 04:2021 (2 xe máy/căn tương đương 6m² / căn)'],
      ['Diện tích hầm đỗ xe thực tế (Required Basement Gross S)', Math.round(result.totalParkingAreaBasement).toLocaleString(), 'm²', 'Nhân hệ số lưu thông 1.5 (ram dốc, lối đi kỹ thuật)'],
      ['Số tầng hầm tối thiểu khuyên dùng (Recommended Basements)', result.recommendedBasementFloors, 'tầng (levels)', `Dựa trên quỹ đỗ xe quy đổi thực tế`],
      
      ['--- HẠ TẦNG XÃ HỘI & MẢNG XANH (CIVIC INFRASTRUCTURE & GREENSPACE) ---', '', '', ''],
      ['Tổng quỹ đất trường học liên kết (Total Required School Land)', Math.round(result.requiredEduLand).toLocaleString(), 'm²', `Tính toán kỹ thuật theo TCVN 3907, TCVN 8793, TCVN 8794 và QCVN 01. Zone: ${input.eduZone || (input.locality === 'tphcm' ? 'compressed' : 'urban')}`],
      ['Trong đó: Đất mầm non mẫu giáo (Preschool Kindergarten Land)', Math.round(result.requiredPreschoolLand).toLocaleString(), 'm²', `TCVN 3907:2021 - ${result.numPreschoolChildren} trẻ x ${input.eduZone === 'compressed' ? 8 : 12} m²/trẻ`],
      ['Trong đó: Đất trường Tiểu học (Primary School Land)', Math.round(result.requiredPrimaryLand).toLocaleString(), 'm²', `TCVN 8793:2021 - ${result.numPrimaryStudents} học sinh x ${input.eduZone === 'compressed' ? 10 : 15} m²/học sinh`],
      ['Trong đó: Đất trường THCS (Junior High School Land)', Math.round(result.requiredSecondaryLand).toLocaleString(), 'm²', `TCVN 8794:2021 - ${result.numSecondaryStudents} học sinh x ${input.eduZone === 'compressed' ? 10 : 15} m²/học sinh`],
      ['Trong đó: Đất trường THPT (High School Land)', Math.round(result.requiredHighSchoolLand || 0).toLocaleString(), 'm²', `QCVN 01:21/BXD - ${result.numHighSchoolStudents || 0} học sinh x ${input.eduZone === 'compressed' ? 10 : 15} m²/học sinh`],
      ['Nhu cầu mảng xanh công cộng đơn vị ở (Required Unit Greenery)', Math.round(result.requiredGreenLand).toLocaleString(), 'm²', 'QCVN 01:2021 định mức 2.0 m²/người (trong đó công viên nội bộ nhóm nhà >= 1.0 m²/người)'],
      ['Quỹ đất trạm y tế đơn vị ở (Required Healthcare Land)', Math.round(result.requiredGovLand).toLocaleString(), 'm²', 'QCVN 01:2021 định mức 0.8 m²/người (tối thiểu 500 m² cho 1 trạm y tế)'],
      ['Quỹ đất công trình văn hóa - thể thao (Required Cultural Land)', Math.round(result.requiredCulturalLand).toLocaleString(), 'm²', 'QCVN 01:2021 chỉ tiêu 0.8 m² / người'],
      
      ['--- QUY PHÒNG PCCC CHI TIẾT (VIETNAM STANDARD FIRE SAFETY COMPLIANCE) ---', '', '', ''],
      ['Khoảng lùi ranh giới phòng vệ (Boundary Retreat Buffer)', 'H < 19m: lùi 0-3m; H >= 28m: lùi tối thiểu 6m', 'm', 'Quy chuẩn QCVN 01 & Quy chuẩn an toàn sinh mạng'],
      ['Gian lánh nạn bắt buộc (Fire Refuge Floor Level)', input.podiumFloors + input.towerFloors > 30 ? 'Chiều cao > 100m: Cần tầng lánh nạn ở khoảng tầng 20 và 40' : 'H < 100m: Trực cứu hộ tăng cường qua hành lang an toàn', 'Quy định PCCC', 'QCVN 06:2022/BXD Phòng cháy chữa cháy nhà cao tầng'],
      ['Đường xe chữa cháy & bãi đỗ xe cứu hỏa (Fire Lane Access)', 'Bề rộng thông thủy mặt đường >= 4.0m, chiều cao tĩnh >= 4.5m', 'Quy định hạ tầng', 'QCVN 06:2022/BXD bắt buộc cho mọi tháp cao tầng']
    ];

    return tsvLines.map(row => row.join('\t')).join('\n');
  };

  // Generate beautiful structured plain english/vn report document
  const generateNarrativeBrief = () => {
    const isVn = lang === 'vietnamese';
    const isEn = lang === 'english';
    const isBi = lang === 'bilingual';

    const header = `================================================================================
DESIGN BRIEF & PLANNING SPECIFICATION FOR DESIGN CONSULTANTS
DỰ THẢO CHỈ TIÊU HOẠCH KIẾN TRÚC & ĐỊNH HƯỚNG THIẾT KẾ Ý TƯỞNG (CONCEPT)
================================================================================
Project: ${input.projectName.toUpperCase()}
Developer: ${developer}
Locality Standard Selection: ${input.locality.toUpperCase()} | Vietnam National Regulations
Date of Generation: ${new Date().toLocaleDateString('vi-VN')}
--------------------------------------------------------------------------------\n`;

    const styleIntro = designStyle === 'luxury' 
      ? 'Style Orientation: Ultra-Luxury High-End Residential. Maximize double-height glass facades, expansive lobby spaces, private lift lobbies, luxury skybar podiums, and large balconies. Focus heavily on landscaping and unique crown architecture.'
      : designStyle === 'green'
      ? 'Style Orientation: Biophilic, Sustainable & Green Architecture. Target LOTUS/LEED Gold Certification. Maximize pocket sky gardens every 5 levels, natural cross-ventilation, eco-friendly concrete, and solar integration on rooftops.'
      : designStyle === 'high-density'
      ? 'Style Orientation: Functionalist, High-Efficiency & Modern Tech. Optimize vertical cores to minimize common corridors. Standardize structural grids of apartments for high industrial precast capability. Maximize saleable area (NSA).'
      : 'Style Orientation: Modern Contemporary Premium. Elegant minimalist lines, balanced solid-void ratio on tower facades, modular multi-purpose utility space at podium, sleek canopy roof detailing, and functional interior layouts.';

    const standardPara = `
1. GENERAL SITE METRICS (THÔNG SỐ CHUNG KHU ĐẤT):
   - Total Plot Area (Diện tích đất): ${Math.round(input.landArea).toLocaleString()} m²
   - Intended Use (Mục đích sử dụng): ${input.projectType === 'chung_cu' ? 'Residential Apartments (Chung cư cao tầng)' : 'Mixed-use Residential & Commercial (Hỗn hợp phức hợp ở và thương mại)'}
   
2. TOWN PLANNING & COVERAGE LIMITS (CĂN CỨ MẬT ĐỘ & HỆ SỐ FAR):
   - Allowed Max Podium Coverage (Mật độ khối đế tối đa tự nhiên): ${result.maxPodiumDensityLimit}% (Podium height: ${input.podiumFloors} levels)
   - Proposed Podium Coverage (Mật độ đế thiết kế đề xuất): ${input.podiumDensityProposed}%
   - Allowed Max Tower Coverage (Mật độ khối tháp nội suy tối đa theo QCVN 01): ${result.interpolatedMaxDensity}% (Based on tower height: ${input.towerFloors} levels, total height ~${(input.podiumFloors * 4.5 + input.towerFloors * 3.2).toFixed(1)}m)
   - Proposed Tower Coverage (Mật độ xây dựng tháp thiết kế): ${input.towerDensityProposed}%
   - Total GFA Allowed Floor Space (Tổng diện tích sàn GFA, không gồm hầm): ${Math.round(result.totalGFA).toLocaleString()} m²
   - Total Target FAR (Tổng hệ số sử dụng đất thiết kế): ${totalFAR.toFixed(2)} [Target Cap configured by Client: 13.0]
   
3. COMMERCIAL PRODUCT MIX TARGETS (ĐỊNH HƯỚNG SẢN PHẨM & CƠ CẤU CĂN HỘ):
   - Net Sellable Area (NSA thương phẩm mục tiêu): ${Math.round(result.residentialNSA).toLocaleString()} m² (Assuming Efficiency factor of ${input.efficiencyRate}%)
   - Average Room Net Area (Căn hộ diện tích thông thủy trung bình): ${input.avgApartmentArea} m²/unit
   - Projected Total Apartment count (Tổng số lượng căn hộ đề xuất): ${result.totalApartments} units
   - Estimated Regulatory Population Load (Tải trọng dân số tính toán theo QCVN 04): ${result.totalPopulation} residents (${input.locality === 'tphcm' ? '3.5' : '3.5'} pax/unit)
   
4. UNDERGROUND PARKING STRATEGY (QUY MÔ HẦM XE - QCVN 04:2021/BXD):
   - Underground plot coverage allowed (Mật độ hầm đỗ xe): ${input.basementDensity}% of parcel area (~${Math.round(input.landArea * input.basementDensity / 100).toLocaleString()} m²)
   - Minimum statutory car parking required (Diện tích đỗ xe ô tô tối thiểu pháp quy): ${Math.round(result.requiredCarArea).toLocaleString()} m² (20 m² per 100 m² of residential usable area)
   - Minimum statutory motorbike parking required (Diện tích đỗ xe máy tối thiểu): ${Math.round(result.requiredMotorbikeArea).toLocaleString()} m² (2 bikes limit per flat, equivalent to 6 m² per flat)
   - Total net minimum underground area needed (Tổng diện tích hầm xe thuần kỹ thuật kèm hệ số 1.5): ${Math.round(result.totalParkingAreaBasement).toLocaleString()} m²
   - Mandatory levels of basement required (Số tầng hầm thiết kế tối thiểu khuyên dùng): ${result.recommendedBasementFloors} Levels

5. FIRE SAFETY COMPLIANCE CHECKLIST (QUY PHÒNG PCCC VIỆT NAM - QCVN 06:2022/BXD):
   - Fire apparatus access track width must be at least 4.0 meters, vertical clearance >= 4.5 meters.
   - Fire engine staging pad with a width of at least 6.0m and length of 15.0m must be located adjacent to one major facade of each tower, capable of supporting heavy 40-ton vehicle hydraulic outriggers.
   - Fire refuge room/floor mandatory rule: Since total height is ~${(input.podiumFloors * 4.5 + input.towerFloors * 3.2).toFixed(1)}m, if total height exceeds 100m, designer must dedicate specific floors as Fire Refuge Floor (Tầng lánh nạn) with fire-rated partition walls of REI 150, connected to pressurized emergency stairwells.

6. SOCIAL BALANCING LAND REQ (NHU CẦU QUỸ ĐẤT ĐÔ THỊ ĐỐI CHIẾU):
   - Total Educational School Land Required (Tổng diện tích đất giáo dục tối thiểu): ${Math.round(result.requiredEduLand).toLocaleString()} m²
     + Preschool / Kindergarten (Mầm non - TCVN 3907:2021): ${result.numPreschoolChildren} children, S_land: ${Math.round(result.requiredPreschoolLand).toLocaleString()} m² (Rate: ${input.eduZone === 'compressed' ? '8' : '12'} m²/child)
     + Primary School (Tiểu học - TCVN 8793:2021): ${result.numPrimaryStudents} students, S_land: ${Math.round(result.requiredPrimaryLand).toLocaleString()} m² (Rate: ${input.eduZone === 'compressed' ? '10' : '15'} m²/student)
     + Junior High School (THCS - TCVN 8794:2021): ${result.numSecondaryStudents} students, S_land: ${Math.round(result.requiredSecondaryLand).toLocaleString()} m² (Rate: ${input.eduZone === 'compressed' ? '10' : '15'} m²/student)
     + High School (THPT - QCVN 01:21/BXD): ${result.numHighSchoolStudents || 0} students, S_land: ${Math.round(result.requiredHighSchoolLand || 0).toLocaleString()} m² (Rate: ${input.eduZone === 'compressed' ? '10' : '15'} m²/student)
   - Unit level public park land (Mảng xanh đơn vị ở - QCVN 01:21): ${Math.round(result.requiredGreenLand).toLocaleString()} m² (2.0 m²/resident, with local garden portion of >= 1.0 m²/resident)
   - Community administrative / Medical desk services support (Y tế, Văn hóa - QCVN 01:21): ${Math.round(result.requiredGovLand + result.requiredCulturalLand).toLocaleString()} m² (including min 500 m² for 1 clinic/health station)

================================================================================
INSTRUCTIONS TO CHIEF ARCHITECTS:
All volumetric schematic designs and tower layouts must strictly respect the above parameters to ensure smooth municipal pre-planning permit approvals (Duyệt Quy hoạch Chi tiết 1/500). Any deviation larger than 2% in coverage or density must be reported immediately with corresponding engineering rationale.
================================================================================`;

    return header + styleIntro + '\n' + standardPara;
  };

  const handleCopyNarrative = () => {
    navigator.clipboard.writeText(generateNarrativeBrief()).then(() => {
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    });
  };

  const handleCopyExcel = () => {
    navigator.clipboard.writeText(generateExcelTSV()).then(() => {
      setCopiedExcel(true);
      setTimeout(() => setCopiedExcel(false), 2000);
    });
  };

  const downloadBriefFile = () => {
    const briefContent = generateNarrativeBrief();
    const blob = new Blob([briefContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Design_Brief_FS_Report_${input.projectName.replace(/\s+/g, '_')}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 text-xs text-[#495057]">
      
      {/* Overview Head */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-[#dee2e6] pb-2 gap-2">
        <div>
          <h4 className="font-bold text-[#1a1a1a] uppercase tracking-wider text-xs flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[#0056b3]" />
            Đóng Gói Chỉ Tiêu Dự Án & Thiết Kế (Design Brief Tool)
          </h4>
          <p className="text-[10px] text-[#6c757d] mt-0.5">
            Tự động biên soạn bộ chỉ tiêu kiến trúc & kỹ thuật chuẩn song ngữ để gửi cho các đơn vị tư vấn quy hoạch kiến trúc trong & ngoài nước.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleCopyExcel}
            className={`px-3 py-1.5 font-mono text-[10px] uppercase font-bold border transition-all flex items-center gap-1 cursor-pointer rounded-xs ${copiedExcel ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'}`}
          >
            {copiedExcel ? <Check className="w-3.5 h-3.5" /> : <Clipboard className="w-3.5 h-3.5" />}
            Copy bảng dán Excel
          </button>
          
          <button
            onClick={downloadBriefFile}
            className="px-3 py-1.5 font-mono text-[10px] uppercase font-bold bg-[#0056b3] hover:bg-[#004085] text-white border border-[#0056b3] transition-all flex items-center gap-1 cursor-pointer rounded-xs shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Tải Brief (.txt)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* Left column Settings controls */}
        <div className="lg:col-span-4 bg-[#f8f9fa] border border-[#dee2e6] p-4 flex flex-col gap-4">
          <div className="font-bold text-[#1a1a1a] text-[10px] uppercase tracking-wider pb-1.5 border-b border-[#dee2e6] flex items-center gap-1">
            <span className="w-1.5 h-3 bg-[#0056b3]"></span>
            Cấu hình Design Brief
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#495057] mb-1">Tên Chủ đầu tư (Client / Developer)</label>
              <input 
                type="text"
                className="bg-white border border-[#dee2e6] px-2.5 py-1.5 text-xs font-bold text-[#1a1a1a] focus:outline-none focus:border-[#0056b3]"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
              />
            </div>

            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#495057] mb-1">Định hướng phong cách kiến trúc</label>
              <select 
                className="bg-white border border-[#dee2e6] px-2 py-1.5 text-xs font-bold focus:outline-none cursor-pointer"
                value={designStyle}
                onChange={(e) => setDesignStyle(e.target.value as any)}
              >
                <option value="luxury">Luxury High-End (Sang trọng, mảng kính lớn, Skybar)</option>
                <option value="modern">Modern Contemporary Premium (Hiện đại, tối giản mặt tháp)</option>
                <option value="green">Biophilic Sky Garden (Kiến trúc mảng xanh, LEED Gold)</option>
                <option value="high-density">Functional Efficiency (Tối đa hóa hiệu suất thương phẩm)</option>
              </select>
            </div>

            <div className="flex flex-col">
              <label className="text-[10px] uppercase font-bold text-[#495057] mb-1">Ngôn ngữ báo cáo</label>
              <div className="flex gap-1.5">
                {[
                  { key: 'bilingual', label: 'Bilingual VN-EN' },
                  { key: 'vietnamese', label: 'Vietnamese Only' },
                  { key: 'english', label: 'English Only' }
                ].map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setLang(item.key as any)}
                    className={`flex-1 py-1.5 font-bold text-[10px] border transition-all ${lang === item.key ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-white text-[#495057] border-[#dee2e6] hover:bg-[#f1f3f5]'}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-2 p-3 bg-amber-50 border border-amber-200 text-[#1a1a1a] text-[10px] leading-relaxed space-y-2">
            <div className="font-extrabold text-amber-800 uppercase flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
              LƯU Ý PCCC QCVN 06:2022/BXD
            </div>
            <p>
              Đối với thiết kế tháp cao hơn <strong>28m</strong>, thiết kế bắt buộc phải dành 5% mảng xanh cho khu vực lùi và bãi đổ xe của xe thang cứu hỏa. 
              Nếu dự án cao hơn <strong>100m</strong>, phải bổ sung tầng hầm đỗ xe PCCC chuyên biệt và <strong>1 tầng lánh nạn chống khói (Fire Refuge Floor)</strong> ở khoảng tầng trung gian. Đơn vị thiết kế nước ngoài phải chú ý tuyệt đối ranh giới pháp lý này.
            </p>
          </div>
        </div>

        {/* Right column Preview document */}
        <div className="lg:col-span-8 flex flex-col gap-3.5">
          
          {/* Quick copy buttons bar */}
          <div className="flex items-center justify-between p-2.5 bg-[#f1f3f5] border border-[#dee2e6] rounded-xs select-none">
            <span className="font-mono text-[10px] text-[#495057] font-bold">PREVIEW BRIEF DOCUMENT (LIVE UPDATING)</span>
            
            <button
              onClick={handleCopyNarrative}
              className={`px-3.5 py-1.5 font-mono text-[10px] uppercase font-bold border transition-all flex items-center gap-1 cursor-pointer rounded-xs ${copiedBrief ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-[#1a1a1a] text-white border-[#1a1a1a] hover:bg-[#495057]'}`}
            >
              {copiedBrief ? <Check className="w-3.5 h-3.5" /> : <Clipboard className="w-3.5 h-3.5" />}
              {copiedBrief ? 'Đã sao chép Brief' : 'Sao chép văn bản tóm tắt'}
            </button>
          </div>

          {/* Document container */}
          <pre className="flex-1 bg-neutral-900 text-gray-200 p-4 font-mono text-[10px] leading-relaxed overflow-x-auto whitespace-pre rounded-xs max-h-[420px] border border-neutral-700 shadow-inner">
            {generateNarrativeBrief()}
          </pre>

          {/* Guidelines on usage */}
          <div className="text-[10.5px] text-[#555] leading-relaxed bg-[#eef1f6] p-3.5 border border-[#c4d0e6] space-y-1.5">
            <div className="font-bold text-[#0056b3] uppercase flex items-center gap-1 text-[11px]">
              <CheckCircle className="w-4 h-4" />
              HƯỚNG DẪN SAO CHÉP EXCEL & GOOGLE SHEETS
            </div>
            <p>
              💡 Nhấp vào nút <strong>"Copy bảng dán Excel"</strong> ở góc phải phía trên. Trình duyệt sẽ sao chép toàn bộ hàng và cột dưới dạng cấu trúc Tab-Separated-Values (TSV). 
              Bạn chỉ cần mở trang tính Microsoft Excel hoặc Google Sheets trống, chọn ô đầu tiên (A1) và bấm <strong>Ctrl + V</strong> (hoặc Cmd + V trên Mac). Toàn bộ dữ liệu số sàn, FAR, mật độ, hầm xe sẽ tự động chui vào các cột ngay ngắn mà không cần gõ thủ công !
            </p>
          </div>

        </div>

      </div>

    </div>
  );
}
