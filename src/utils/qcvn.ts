/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FSInput, FSResult, BedroomRatio, LocalityType, ProjectType } from '../types';

// Area Columns defined in QCVN 01:2021/BXD rules
export const AREA_COLS = [3000, 10000, 18000, 35000];

// Height rows
export const HEIGHT_ROWS = [16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46, 120]; // 120 is used to represent >46

// Table 2.9 - Maximum pure construction density of residential apartment groups (%)
export const TABLE_2_9: Record<number, number[]> = {
  16: [75, 65, 63, 60],
  19: [75, 60, 58, 55],
  22: [75, 57, 55, 52],
  25: [75, 53, 51, 48],
  28: [75, 50, 48, 45],
  31: [75, 48, 46, 43],
  34: [75, 46, 44, 41],
  37: [75, 44, 42, 39],
  40: [75, 43, 41, 38],
  43: [75, 42, 40, 37],
  46: [75, 41, 39, 36],
  120: [75, 40, 38, 35] // >46
};

// Table 2.10 - Maximum pure density for commercial/service or mixed-use lands (%)
export const TABLE_2_10: Record<number, number[]> = {
  16: [80, 70, 68, 65],
  19: [80, 65, 63, 60],
  22: [80, 62, 60, 57],
  25: [80, 58, 56, 53],
  28: [80, 55, 53, 50],
  31: [80, 53, 51, 48],
  34: [80, 51, 49, 46],
  37: [80, 49, 47, 44],
  40: [80, 48, 46, 43],
  43: [80, 47, 45, 42],
  46: [80, 46, 44, 41],
  120: [80, 45, 43, 40] // >46
};

// Helper 1D interpolation
function interpolate1D(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (Math.abs(x2 - x1) < 1e-6) return y1;
  return y1 + ((x - x1) / (x2 - x1)) * (y2 - y1);
}

/**
 * Calculates Maximum Pure Construction Density based on Land Area and Height.
 * Uses bilinear interpolation based on QCVN 01:2021/BXD.
 */
export function calculateQCVNDensity(area: number, height: number, type: ProjectType): {
  density: number;
  nearestHeights: number[];
  nearestAreas: number[];
  matrixValues: number[][];
  explanation: string;
} {
  const table = type === 'chung_cu' ? TABLE_2_9 : TABLE_2_10;
  const tableName = type === 'chung_cu' ? 'Bảng 2.9 (Nhà chung cư)' : 'Bảng 2.10 (Đất dịch vụ đô thị & hỗn hợp)';

  // Find column bounds for Land Area (3000 to 35000)
  let a1 = AREA_COLS[0];
  let a2 = AREA_COLS[AREA_COLS.length - 1];
  let colIdx1 = 0;
  let colIdx2 = AREA_COLS.length - 1;

  if (area <= a1) {
    a1 = a2 = AREA_COLS[0];
    colIdx1 = colIdx2 = 0;
  } else if (area >= a2) {
    a1 = a2 = AREA_COLS[AREA_COLS.length - 1];
    colIdx1 = colIdx2 = AREA_COLS.length - 1;
  } else {
    for (let i = 0; i < AREA_COLS.length - 1; i++) {
      if (area >= AREA_COLS[i] && area <= AREA_COLS[i+1]) {
        a1 = AREA_COLS[i];
        a2 = AREA_COLS[i+1];
        colIdx1 = i;
        colIdx2 = i + 1;
        break;
      }
    }
  }

  // Find row bounds for Height
  let h1 = HEIGHT_ROWS[0];
  let h2 = HEIGHT_ROWS[HEIGHT_ROWS.length - 2]; // 46 is second to last
  let rowKey1 = 16;
  let rowKey2 = 46;

  if (height <= 16) {
    h1 = h2 = 16;
  } else if (height > 46) {
    h1 = h2 = 120; // >46
  } else {
    for (let i = 0; i < HEIGHT_ROWS.length - 1; i++) {
      if (height >= HEIGHT_ROWS[i] && height <= HEIGHT_ROWS[i+1]) {
        h1 = HEIGHT_ROWS[i];
        h2 = HEIGHT_ROWS[i+1];
        break;
      }
    }
  }

  rowKey1 = h1;
  rowKey2 = h2;

  // Retrieve Matrix Values
  const v11 = table[rowKey1][colIdx1];
  const v21 = table[rowKey1][colIdx2];
  const v12 = table[rowKey2][colIdx1];
  const v22 = table[rowKey2][colIdx2];

  let density = 0;
  let explanation = '';

  // Interp logic
  if (h1 === h2 && a1 === a2) {
    density = v11;
    explanation = `Diện tích đất (${area.toLocaleString()} m²) và Chiều cao (${height}m) nằm ngoài biên của bảng. Lấy giá trị góc: ${density}%.`;
  } else if (h1 === h2) {
    // 1D area interpolation
    density = interpolate1D(a1, v11, a2, v21, area);
    explanation = `Chiều cao ${height > 46 ? '> 46m' : `≤ 16m`}. Nội suy tuyến tính 1 chiều (theo Diện tích) giữa ${a1} m² (${v11}%) và ${a2} m² (${v21}%): Kết quả ${density.toFixed(2)}%.`;
  } else if (a1 === a2) {
    // 1D height interpolation
    density = interpolate1D(h1, v11, h2, v12, height);
    explanation = `Diện tích đất nằm ngoài biên (${area < 3000 ? '≤ 3,000m²' : '≥ 35,000m²'}). Nội suy tuyến tính 1 chiều (theo Chiều cao) giữa ${h1}m (${v11}%) và ${h2 === 120 ? '>46' : `${h2}`}m (${v12}%): Kết quả ${density.toFixed(2)}%.`;
  } else {
    // 2D Bilinear Interpolation
    // 1st direction (along land area) at bound row 1
    const r1 = interpolate1D(a1, v11, a2, v21, area);
    // 1st direction at bound row 2
    const r2 = interpolate1D(a1, v12, a2, v22, area);
    // 2nd direction (between the two results along Height)
    density = interpolate1D(h1, r1, h2, r2, height);

    explanation = `Nội suy song tuyến tính (Bilinear Interpolation) từ ${tableName}:\n` +
      `- Ở chiều cao ${h1}m: Nội suy diện tích đất giữa ${a1.toLocaleString()}m² (${v11}%) và ${a2.toLocaleString()}m² (${v21}%) ra ${r1.toFixed(2)}%\n` +
      `- Ở chiều cao ${h2 === 120 ? '>46' : `${h2}`}m: Nội suy diện tích đất giữa ${a1.toLocaleString()}m² (${v12}%) và ${a2.toLocaleString()}m² (${v22}%) ra ${r2.toFixed(2)}%\n` +
      `- Kết hợp nội suy theo chiều cao ${height}m giữa ${h1}m (${r1.toFixed(2)}%) và ${h2 === 120 ? '>46' : `${h2}`}m (${r2.toFixed(2)}%): Kết quả cuối cùng là ${density.toFixed(2)}%.`;
  }

  return {
    density: parseFloat(density.toFixed(2)),
    nearestHeights: [h1, h2],
    nearestAreas: [a1, a2],
    matrixValues: [
      [v11, v21],
      [v12, v22]
    ],
    explanation
  };
}

/**
 * Calculations for HCMC or Dong Nai detailed population mix coefficients
 */
export function calculateLocalPopulation(
  bedroomMix: BedroomRatio[],
  locality: LocalityType,
  isResettlementOrSocial: boolean = false
): {
  totalPop: number;
  avgPeoplePerApartment: number;
  methodDescription: string;
  mixResultsLines: string[];
} {
  let totalPop = 0;
  let totalApartments = 0;
  let lines: string[] = [];
  let desc = '';

  if (locality === 'tphcm') {
    desc = isResettlementOrSocial 
      ? 'Áp dụng Quyết định số 32/2025/QĐ-UBND TP.HCM (Dành cho nhà ở xã hội / tái định cư)'
      : 'Áp dụng Quyết định số 32/2025/QĐ-UBND TP.HCM (Nhà chung cư thương phẩm)';

    bedroomMix.forEach(item => {
      let peoplePerCăn = 3.5; // default fallback
      const s = item.avgArea;
      const r = item.ratio / 100;
      
      if (!isResettlementOrSocial) {
        // Commercial HCMC Rules
        if (item.bedrooms === 1) {
          peoplePerCăn = (s >= 25 && s <= 32) ? 1.0 : (s > 32 && s <= 56) ? 2.0 : 2.0;
        } else if (item.bedrooms === 2) {
          peoplePerCăn = (s >= 45 && s <= 64) ? 2.0 : (s > 64 && s <= 96) ? 3.0 : 3.0;
        } else if (item.bedrooms === 3) {
          peoplePerCăn = (s >= 70 && s <= 128) ? 4.0 : (s > 128 && s <= 160) ? 5.0 : 5.0;
        } else {
          peoplePerCăn = 6.0; // 4+ beds or > 160m2
        }
      } else {
        // Social / Resettlement HCMC Rules
        if (item.bedrooms === 1) {
          peoplePerCăn = (s >= 25 && s <= 32) ? 1.0 : (s > 32 && s < 45) ? 1.5 : 1.5;
        } else if (item.bedrooms === 2) {
          peoplePerCăn = (s >= 45 && s < 55) ? 2.0 : (s >= 55 && s < 70) ? 2.5 : (s >= 70 && s <= 75) ? 3.0 : 3.0;
        } else if (item.bedrooms === 3) {
          peoplePerCăn = (s <= 100) ? 3.5 : 4.0;
        } else {
          peoplePerCăn = 4.5;
        }
      }

      totalApartments += item.ratio; // representing standard fractions
      totalPop += item.ratio * peoplePerCăn;
      lines.push(`- Căn hộ ${item.bedrooms} PN (Thông thủy TB ${s} m²): Quy đổi ${peoplePerCăn} người/căn (${(item.ratio).toFixed(0)}% cơ cấu)`);
    });
  } else if (locality === 'dong_nai') {
    desc = 'Áp dụng Quyết định số 09/2025/QĐ-UBND Tỉnh Đồng Nai (Bản hành tháng 02/2025)';

    bedroomMix.forEach(item => {
      let peoplePerCăn = 3.5;
      const s = item.avgArea;
      
      if (item.bedrooms === 1) {
        peoplePerCăn = (s >= 25 && s <= 45) ? 1.5 : 2.0;
      } else if (item.bedrooms === 2) {
        peoplePerCăn = (s >= 45 && s <= 70) ? 2.5 : (s > 70 && s <= 100) ? 3.0 : (s > 100 && s <= 125) ? 3.5 : 4.5;
      } else if (item.bedrooms === 3) {
        peoplePerCăn = (s >= 70 && s <= 100) ? 3.5 : (s > 100 && s <= 125) ? 4.0 : 5.0;
      } else if (item.bedrooms >= 4) {
        peoplePerCăn = (s >= 100 && s <= 125) ? 4.5 : 5.5;
      }

      totalApartments += item.ratio;
      totalPop += item.ratio * peoplePerCăn;
      lines.push(`- Căn hộ ${item.bedrooms} PN (Thông thủy TB ${s} m²): Quy đổi ${peoplePerCăn} người/căn (${(item.ratio).toFixed(0)}% cơ cấu)`);
    });
  }

  const avgPeoplePerApartment = totalApartments > 0 ? totalPop / totalApartments : 3.5;
  return {
    totalPop,
    avgPeoplePerApartment,
    methodDescription: desc,
    mixResultsLines: lines
  };
}

/**
 * Standard complete calculation of all FS Parameters based on input state
 */
export function calculateFS(input: FSInput): FSResult {
  const landArea = input.landArea;
  const projectType = input.projectType;

  // Calculat maximal regulatory QCVN density
  const totalHeight = (input.podiumFloors * input.podiumFloorHeight) + (input.towerFloors * input.towerFloorHeight);
  const qcvnDenseCalc = calculateQCVNDensity(landArea, totalHeight, projectType);

  // Maximum podium density according to QCVN height <= 16m row
  const qcvnPodiumDenseCalc = calculateQCVNDensity(landArea, 16, projectType);
  const maxPodiumDensityLimit = qcvnPodiumDenseCalc.density;

  // Set default proposed densities if they exceed regulatory ones, clamp them
  const towerDensityActual = Math.min(input.towerDensityProposed, qcvnDenseCalc.density);
  const podiumDensityActual = Math.min(input.podiumDensityProposed, maxPodiumDensityLimit);

  // GFA & NSA
  // GFA = (Đất x Mật độ khối đế x Số tầng đế) + (Đất x Mật độ khối tháp x Số tầng tháp) (Bỏ hầm & mái)
  // Support custom floor footprint ratio if enabled
  let podiumGFA = 0;
  let towerGFA = 0;

  // 1. Calculate average people per apartment first, as it is needed for GFA/Population planning
  let avgPeoplePerApartment = 3.5;
  let populationMethodDesc = 'Mặc định QCVN 04:2021/BXD (3.5 người/căn)';

  if (input.useDetailedMix && input.bedroomMix && input.bedroomMix.length > 0) {
    const isSoc = input.locality === 'tphcm' && input.projectName.toLowerCase().includes('xh') || false;
    const localMix = calculateLocalPopulation(input.bedroomMix, input.locality, isSoc);
    avgPeoplePerApartment = localMix.avgPeoplePerApartment;
    populationMethodDesc = localMix.methodDescription + ` (Bình quân ${avgPeoplePerApartment.toFixed(2)} người/căn)`;
  } else {
    // Normal population calculation
    if (input.locality === 'tphcm') {
      avgPeoplePerApartment = 3.5;
      populationMethodDesc = 'TP.HCM Cơ bản (Tính 3.5 người/căn)';
    } else if (input.locality === 'dong_nai') {
      avgPeoplePerApartment = 3.53;
      populationMethodDesc = 'Đồng Nai Cơ bản (Tính 3.53 người/căn theo QĐ 09/2025)';
    } else {
      avgPeoplePerApartment = 3.5;
      populationMethodDesc = 'QCVN Tiêu chuẩn (Tính 3.5 người/căn)';
    }
  }

  // GFA & NSA Calculations
  // GFA = (Đất x Mật độ khối đế x Số tầng đế) + (Đất x Mật độ khối tháp x Số tầng tháp) (Bỏ hầm & mái)
  podiumGFA = 0;
  const towerFloorGFAs: number[] = [];

  if (input.useCustomFloorRatios && input.customFloorRatios) {
    // Collect customized footprint % for each floor.
    // Index 0 to (podiumFloors - 1) are podium levels.
    // Index podiumFloors to (podiumFloors + towerFloors - 1) are tower levels.
    for (let i = 0; i < input.podiumFloors; i++) {
      const customVal = input.customFloorRatios[i];
      const ratio = (customVal !== undefined && customVal !== null) ? customVal : input.podiumDensityProposed;
      const actualRatio = Math.min(ratio, maxPodiumDensityLimit);
      podiumGFA += landArea * (actualRatio / 100);
    }
    for (let i = 0; i < input.towerFloors; i++) {
      const idx = input.podiumFloors + i;
      const customVal = input.customFloorRatios[idx];
      const ratio = (customVal !== undefined && customVal !== null) ? customVal : input.towerDensityProposed;
      const actualRatio = Math.min(ratio, qcvnDenseCalc.density);
      towerFloorGFAs.push(landArea * (actualRatio / 100));
    }
  } else {
    podiumGFA = landArea * (podiumDensityActual / 100) * input.podiumFloors;
    const singleTowerFloorGFA = landArea * (towerDensityActual / 100);
    for (let i = 0; i < input.towerFloors; i++) {
      towerFloorGFAs.push(singleTowerFloorGFA);
    }
  }

  towerGFA = towerFloorGFAs.reduce((sum, val) => sum + val, 0);
  const totalGFA = podiumGFA + towerGFA;

  // Split Tower GFA into Commercial vs Residential
  const efficiencyDecimal = input.efficiencyRate / 100;
  const explicitCommercialFloors = Math.min(input.towerFloors, input.towerCommercialFloors || 0);
  
  // Default: Tower floors are residential except for explicit commercial tower floors
  const towerFloorFunctions = Array(input.towerFloors).fill('residential');
  for (let i = 0; i < explicitCommercialFloors; i++) {
    towerFloorFunctions[i] = 'commercial';
  }

  let autoOptimizeApplied = false;

  if (input.autoOptimizeGFAForPopulationCap && input.maxPopulationCap && input.maxPopulationCap > 0) {
    // Total maximum apartments allowed based on population cap
    const maxApartmentsAllowed = Math.floor(input.maxPopulationCap / avgPeoplePerApartment);
    
    // Scan from top of tower to bottom to allocate residential floors so we fit in population cap
    let accumulatedApartments = 0;
    const optimizedFloorFunctions = Array(input.towerFloors).fill('commercial');
    
    for (let i = input.towerFloors - 1; i >= 0; i--) {
      // Respect explicit commercial floors set by user
      if (i < explicitCommercialFloors) {
        optimizedFloorFunctions[i] = 'commercial';
        continue;
      }
      
      const floorGFA = towerFloorGFAs[i];
      const floorNSA = floorGFA * efficiencyDecimal;
      const floorApartments = floorNSA / input.avgApartmentArea;
      
      if (accumulatedApartments + floorApartments <= maxApartmentsAllowed) {
        optimizedFloorFunctions[i] = 'residential';
        accumulatedApartments += floorApartments;
      } else {
        optimizedFloorFunctions[i] = 'commercial';
        autoOptimizeApplied = true;
      }
    }
    
    for (let i = 0; i < input.towerFloors; i++) {
      towerFloorFunctions[i] = optimizedFloorFunctions[i];
    }
  }

  // Calculate final floor counts and GFAs based on resolved function for each floor
  let towerResidentialGFA = 0;
  let towerCommercialGFA = 0;
  let towerCommercialFloorsActual = 0;
  let towerResidentialFloorsActual = 0;

  for (let i = 0; i < input.towerFloors; i++) {
    if (towerFloorFunctions[i] === 'residential') {
      towerResidentialGFA += towerFloorGFAs[i];
      towerResidentialFloorsActual++;
    } else {
      towerCommercialGFA += towerFloorGFAs[i];
      towerCommercialFloorsActual++;
    }
  }

  const residentialGFA = towerResidentialGFA;
  const commercialGFA = podiumGFA + towerCommercialGFA;
  
  // NSA = Residential GFA * efficiency coefficient (default 78%)
  const residentialNSA = residentialGFA * efficiencyDecimal;
  const commercialNSA = commercialGFA * 0.70; // Assumed 70% efficiency for commercial areas
  const totalNSA = residentialNSA; // Centred on Residential Net Sellable Area for population calculation

  // Apartments & Population based on final residential NSA
  const totalApartments = Math.round(residentialNSA / input.avgApartmentArea);
  const totalPopulation = Math.round(totalApartments * avgPeoplePerApartment);

  // Parking Space Calculations
  // Chỗ đỗ ô tô: Tối thiểu 20m2 đỗ xe cho mỗi 100m2 diện tích sử dụng (NSA) căn hộ.
  const requiredCarArea = (residentialNSA * 20) / 100; // m2
  // standard regulatory area per car spot in VN is 25 m2 on paper (but QCVN is 20m2/100m2 NSA)
  // Let's divide by 25 to get physical spots needed (standard size is 25m2/spot)
  const requiredCarSpots = Math.round(requiredCarArea / 25);

  // Chỗ đỗ xe máy: Tối thiểu 2 chỗ đỗ (tương đương 6m2) cho mỗi căn hộ.
  const requiredMotorbikeSpots = totalApartments * 2;
  const requiredMotorbikeArea = totalApartments * 6; // 6m2 total per apartment

  // Quy đổi diện tích hầm: Tổng diện tích đậu xe thực tế cần nhân thêm hệ số 1.5 (cho đường dốc, lối giao thông).
  const totalParkingAreaPaper = requiredCarArea + requiredMotorbikeArea;
  const totalParkingAreaBasement = totalParkingAreaPaper * 1.5;

  // Số tầng hầm = Tổng diện tích hầm yêu cầu / (Diện tích đất x Mật độ hầm cho phép, thường là 90-100%)
  const maxBasementFootprint = landArea * (input.basementDensity / 100);
  const requiredBasementFloors = totalParkingAreaBasement / maxBasementFootprint;
  const recommendedBasementFloors = Math.ceil(requiredBasementFloors);

  // QCVN 01:2021/BXD and TCVN core educational standards:
  // 1. Preschool / Kindergarten (TCVN 3907:2021):
  //    - Rate: 50 children / 1000 residents = 5.0% of population
  //    - Standard Land Area: 12 m² / child
  //    - Compressed area: 8 m² / child
  const numPreschoolChildren = Math.round(totalPopulation * 0.05);
  const eduZone = input.eduZone || (input.locality === 'tphcm' ? 'compressed' : 'urban');
  const preschoolRate = eduZone === 'compressed' ? 8 : 12;
  const requiredPreschoolLand = numPreschoolChildren * preschoolRate;

  // 2. Primary School (TCVN 8793:2021):
  //    - Rate: 65 students / 1000 residents = 6.5% of population
  //    - Standard Land Area: 15 m² / student
  //    - Compressed area: 10 m² / student
  const numPrimaryStudents = Math.round(totalPopulation * 0.065);
  const primaryRate = eduZone === 'compressed' ? 10 : 15;
  const requiredPrimaryLand = numPrimaryStudents * primaryRate;

  // 3. Junior High School / THCS (TCVN 8794:2021):
  //    - Rate: 55 students / 1000 residents = 5.5% of population
  //    - Standard Land Area: 15 m² / student
  //    - Compressed area: 10 m² / student
  const numSecondaryStudents = Math.round(totalPopulation * 0.055);
  const secondaryRate = eduZone === 'compressed' ? 10 : 15;
  const requiredSecondaryLand = numSecondaryStudents * secondaryRate;

  // 4. High School / THPT (QCVN 01:2021/BXD):
  //    - Rate: 40 students / 1000 residents = 4.0% of population
  //    - Standard Land Area: 15 m² / student
  //    - Compressed area: 10 m² / student
  const numHighSchoolStudents = Math.round(totalPopulation * 0.040);
  const highSchoolRate = eduZone === 'compressed' ? 10 : 15;
  const requiredHighSchoolLand = numHighSchoolStudents * highSchoolRate;

  // Total education land required (Sum of all 4 tiers)
  const requiredEduLand = requiredPreschoolLand + requiredPrimaryLand + requiredSecondaryLand + requiredHighSchoolLand;

  // QCVN 01:2021/BXD Healthcare / Medical land:
  // - Minimum 500 m² per local clinic/health-station (Trạm y tế)
  // - Unit Rate: 0.8 m² / resident
  const requiredGovLand = Math.max(500, totalPopulation * 0.8);
  const requiredGreenLand = totalPopulation * 2.0;
  const requiredCulturalLand = totalPopulation * 0.8;

  // ==========================================
  // CALCULATE ESCAPE STAIRS (QCVN 06:2022 / SỬA ĐỔI 01:2023)
  // ==========================================
  const pcccHeight = Math.max(1, totalHeight - input.towerFloorHeight);
  const typicalFloorArea = towerDensityActual > 0 ? (landArea * (towerDensityActual / 100)) : 0;
  const pcccHasSprinklers = input.pcccHasSprinklers !== false;
  const pcccCorridorType = input.pcccCorridorType || 'middle_double';
  const bldgWidthAssumed = input.pcccBldgWidth || 20;
  const estBldgLength = typicalFloorArea > 0 ? (typicalFloorArea / bldgWidthAssumed) : 0;
  
  const occupantsPerFloor = Math.ceil(totalPopulation / Math.max(1, input.towerFloors));
  
  const maxDeadEndDistance = pcccHasSprinklers ? 25 : 20; // m
  const maxBetweenDistance = pcccHasSprinklers ? 50 : 40; // m
  
  const singleStairIssues: string[] = [];
  
  // Checking QCVN 06:2022 / SĐ1:2023 Rules for single stair:
  if (pcccHeight > 28) {
    singleStairIssues.push(`Chiều cao PCCC (${pcccHeight.toFixed(1)}m > 28m) hoặc số tầng tháp (${input.towerFloors} tầng > 9 tầng) vượt ngưỡng tối đa cho phép bố trí 1 thang bộ thoát hiểm.`);
  }
  
  if (typicalFloorArea > 500) {
    singleStairIssues.push(`Diện tích sàn tầng tháp điển hình (${Math.round(typicalFloorArea).toLocaleString()} m² > 500 m²) vượt ngưỡng tối đa cho phép của buồng thang đơn lẻ.`);
  } else if (pcccHeight <= 15 && typicalFloorArea > 300) {
    singleStairIssues.push(`Với nhà ≤ 15m, diện tích sàn điển hình (${Math.round(typicalFloorArea).toLocaleString()} m² > 300 m²) vẫn lớn hơn giới hạn cho phép sử dụng 1 thang bộ.`);
  }
  
  if (occupantsPerFloor > 50) {
    singleStairIssues.push(`Mật độ người tối đa trên một tầng (${occupantsPerFloor} người > 50 người) vượt giới hạn cho phép sử dụng 1 thang bộ.`);
  } else if (pcccHeight <= 15 && occupantsPerFloor > 20) {
    singleStairIssues.push(`Với nhà ≤ 15m, mật độ người tối đa chỉ được 20 người/tầng nếu muốn bố trí 1 thang bộ thoát hiểm (hiện tại tính toán: ${occupantsPerFloor} người/tầng).`);
  }
  
  if (pcccHeight > 15 && !pcccHasSprinklers) {
    singleStairIssues.push(`Chiều cao PCCC > 15m bắt buộc phải ứng dụng hệ thống chữa cháy tự động (Sprinkler) để được xem xét thiết kế 1 thang bộ thoát nạn.`);
  }
  
  const singleStairAllowed = singleStairIssues.length === 0;
  
  // 1. Calculate minimum stairs based on height and area rules (1 or 2 minimum)
  const stairsByCodeLimit = singleStairAllowed ? 1 : 2;
  
  // 2. Calculate minimum stairs based on fire compartment limits (max 3000m2 with sprinklers, 2000m2 without)
  const maxCompartmentArea = pcccHasSprinklers ? 3000 : 2000;
  const numCompartments = Math.ceil(typicalFloorArea / maxCompartmentArea);
  const stairsByCompartmentLimit = singleStairAllowed ? 1 : Math.max(2, numCompartments * 2);
  
  // 3. Calculate minimum stairs based on travel distance in corridor
  let stairsByDistanceLimit = 1;
  if (estBldgLength > maxDeadEndDistance) {
    // Layout requires at least 2 stairs. If the length is longer than can be served by 2 stairs:
    // L_max_2 = maxBetweenDistance + 2 * maxDeadEndDistance
    // For N stairs (N >= 2), L_max_N = (N - 1) * maxBetweenDistance + 2 * maxDeadEndDistance
    const needed = 1 + Math.ceil((estBldgLength - 2 * maxDeadEndDistance) / maxBetweenDistance);
    stairsByDistanceLimit = Math.max(2, needed);
  }
  
  const minEscapeStairs = Math.max(stairsByCodeLimit, stairsByCompartmentLimit, stairsByDistanceLimit);
  
  // Compile explanation
  let pcccExplanation = `🚀 ĐÁNH GIÁ CHỈ TIÊU PCCC THEO QUY CHUẨN QCVN 06:2022/BXD & SỬA ĐỔI 01:2023/BXD:\n\n`;
  pcccExplanation += `1. **Phạm vi Chiều cao phòng cháy:** Chiều cao PCCC công trình từ lối vào của xe chữa cháy đến sàn tầng sử dụng cao nhất là **${pcccHeight.toFixed(1)}m**.\n`;
  pcccExplanation += `2. **Diện tích sàn điển hình:** Diện tích xây dựng khối tháp điển hình là **${Math.round(typicalFloorArea).toLocaleString()} m²**.\n`;
  pcccExplanation += `3. **Mật độ hành khách quy đổi:** Bình quân trên mỗi tầng tháp có **${occupantsPerFloor} người/tầng**.\n`;
  
  if (singleStairAllowed) {
    pcccExplanation += `👉 **KẾT LUẬN: ĐỦ điều kiện bố trí 1 thang bộ thoát hiểm.** Công trình nằm trong nhóm quy mô đặc biệt, được phép dùng duy nhất 1 buồng thang bộ thoát nạn không nhiễm khói (Phải là loại N1 hoặc N2/N3 có khí áp suất dương) kết hợp hệ thống Sprinkler tự động toàn tòa nhà và lối thoát cứu nạn khẩn cấp từ các căn hộ.\n`;
  } else {
    pcccExplanation += `👉 **KẾT LUẬN: Khối tháp BẮT BUỘC có từ 2 thang bộ thoát hiểm trở lên.** Không đủ điều kiện dùng 1 sảnh thang bộ thoát hiểm do:\n`;
    singleStairIssues.forEach((issue) => {
      pcccExplanation += `  - ${issue}\n`;
    });
  }
  
  return {
    interpolatedMaxDensity: qcvnDenseCalc.density,
    maxPodiumDensityLimit,
    proposedTotalDensity: podiumDensityActual, // Represented by podium footprint scale
    
    podiumGFA,
    towerGFA,
    totalGFA,
    
    residentialGFA,
    commercialGFA,

    towerCommercialGFA,
    towerResidentialGFA,
    towerCommercialFloorsActual,
    towerResidentialFloorsActual,
    autoOptimizeApplied,
    
    residentialNSA,
    commercialNSA,
    totalNSA: residentialNSA + commercialNSA,
    
    totalApartments,
    totalPopulation,
    populationMethodDesc,
    
    requiredCarSpots,
    requiredCarArea,
    requiredMotorbikeSpots,
    requiredMotorbikeArea,
    totalParkingAreaPaper,
    totalParkingAreaBasement,
    
    maxBasementFootprint,
    requiredBasementFloors: parseFloat(requiredBasementFloors.toFixed(2)),
    recommendedBasementFloors,
    requiredEduLand,
    requiredPreschoolLand,
    requiredPrimaryLand,
    requiredSecondaryLand,
    requiredHighSchoolLand,
    numPreschoolChildren,
    numPrimaryStudents,
    numSecondaryStudents,
    numHighSchoolStudents,
    requiredGovLand,
    requiredGreenLand,
    requiredCulturalLand,
    
    // QCVN 06 elements
    pcccHeight,
    typicalFloorArea,
    pcccHasSprinklers,
    pcccCorridorType,
    bldgWidthAssumed,
    estBldgLength,
    singleStairAllowed,
    singleStairIssues,
    minEscapeStairs,
    stairsByCodeLimit,
    stairsByDistanceLimit,
    stairsByCompartmentLimit,
    maxDeadEndDistance,
    maxBetweenDistance,
    pcccExplanation,
    
    interpolationSteps: {
      height: totalHeight,
      nearestHeights: qcvnDenseCalc.nearestHeights,
      nearestAreas: qcvnDenseCalc.nearestAreas,
      matrixValues: qcvnDenseCalc.matrixValues,
      calculationText: qcvnDenseCalc.explanation
    }
  };
}

/**
 * Generates clear, professional Markdown Report formatted exactly as requested.
 */
export function generateMarkdownReport(input: FSInput, result: FSResult): string {
  const isChungCu = input.projectType === 'chung_cu';
  const totalHeight = (input.podiumFloors * input.podiumFloorHeight) + (input.towerFloors * input.towerFloorHeight);
  
  let bedMixLines = '';
  if (input.useDetailedMix && input.bedroomMix) {
    const isSoc = input.locality === 'tphcm' && input.projectName.toLowerCase().includes('xh') || false;
    const mixResult = calculateLocalPopulation(input.bedroomMix, input.locality, isSoc);
    bedMixLines = '\n**Cơ cấu căn hộ chi tiết:**\n' + mixResult.mixResultsLines.join('\n');
  }

  return `### BÁO CÁO PHÂN TÍCH FEASIBILITY STUDY (FS) DỰ ÁN: ${input.projectName.toUpperCase()}

# 1. Thông số đầu vào
*   **Tên dự án:** ${input.projectName}
*   **Diện tích khu đất:** ${input.landArea.toLocaleString()} m²
*   **Thể loại công trình:** ${isChungCu ? 'Nhà chung cư (Thuần ở)' : 'Công trình hỗn hợp / Thương mại'}
*   **Đơn vị hành chính tính toán chỉ tiêu:** ${
    input.locality === 'tphcm' ? 'TP. Hồ Chí Minh (QĐ 32/2025/QĐ-UBND)' : 
    input.locality === 'dong_nai' ? 'Tỉnh Đồng Nai (QĐ 09/2025/QĐ-UBND)' : 
    'Quy chuẩn Quốc gia QCVN 04:2021/BXD'
  }
*   **Quy mô khối đế (Podium):** ${input.podiumFloors} tầng, chiều cao tầng trung bình ${input.podiumFloorHeight}m. Mật độ xây dựng khối đế đề xuất: ${input.podiumDensityProposed}% (QCVN tối đa: ${result.maxPodiumDensityLimit}%).
*   **Quy mô khối tháp (Tower):** ${input.towerFloors} tầng, chiều cao tầng trung bình ${input.towerFloorHeight}m. Mật độ xây dựng khối tháp đề xuất: ${input.towerDensityProposed}% (QCVN tối đa: ${result.interpolatedMaxDensity}%).
*   **Chiều cao xây dựng tối đa của công trình:** ${totalHeight}m (đầu vào nội suy).
*   **Hệ số hiệu dụng sàn (NSA/GFA khối ở):** ${input.efficiencyRate}%
*   **Diện tích thông thủy trung bình mỗi căn hộ:** ${input.avgApartmentArea} m²
*   **Mật độ tầng hầm cho phép tối đa:** ${input.basementDensity}%${bedMixLines}

---

# 2. Chỉ tiêu Quy hoạch Kiến trúc (Kèm diễn giải nội suy)
*   **Mật độ xây dựng khối đế tối đa cho phép:** **${result.maxPodiumDensityLimit}%** (Tra cứu QCVN ở cao độ $\le$ 16m)
*   **Mật độ xây dựng khối tháp tối đa cho phép:** **${result.interpolatedMaxDensity}%** (Kết quả nội suy ở cao độ ${totalHeight}m)
*   **Hệ số sử dụng đất (FAR - Floor Area Ratio) đề xuất:** **${(result.totalGFA / input.landArea).toFixed(2)} lần**

### Diễn giải thuật toán nội suy mật độ (Theo QCVN 01:2021/BXD):
${result.interpolationSteps.calculationText}

---

# 3. Chỉ tiêu Thương phẩm & Dân số
*   **Tổng diện tích sàn xây dựng (GFA - Gross Floor Area) đề xuất (không hầm, không mái):** **${Math.round(result.totalGFA).toLocaleString()} m²**
    *   *Diện tích sàn xây dựng khối đế:* ${Math.round(result.podiumGFA).toLocaleString()} m² (${input.podiumFloors} tầng x Mật độ ${Math.min(input.podiumDensityProposed, result.maxPodiumDensityLimit)}%)
    *   *Diện tích sàn xây dựng khối tháp:* ${Math.round(result.towerGFA).toLocaleString()} m² (${input.towerFloors} tầng x Mật độ ${Math.min(input.towerDensityProposed, result.interpolatedMaxDensity)}%)
*   **Diện tích thương phẩm khối căn hộ (NSA - Net Sellable Area):** **${Math.round(result.residentialNSA).toLocaleString()} m²** (${input.efficiencyRate}% hiệu dụng sàn khối tháp).
*   **Tổng số lượng căn hộ dự kiến:** **${result.totalApartments} căn** (NSA / ${input.avgApartmentArea} m²)
*   **Tổng dân số dự kiến:** **${result.totalPopulation.toLocaleString()} người**
*   **Phương pháp tính toán dân số:** *${result.populationMethodDesc}*

---

# 4. Tính toán Giao thông tĩnh (Hầm xe)
Theo QCVN 04:2021/BXD về chỉ tiêu diện tích hầm đỗ xe tối thiểu:
*   **Diện tích đỗ ô tô yêu cầu:** Tối thiểu 20m² đỗ xe / 100m² diện tích sử dụng căn hộ (NSA)
    *   *Diện tích ô tô cần đáp ứng:* **${Math.round(result.requiredCarArea).toLocaleString()} m²** (quy đổi khoảng **${result.requiredCarSpots}** chỗ đỗ xe ô tô tiêu chuẩn)
*   **Diện tích đỗ xe máy yêu cầu:** Tối thiểu 2 chỗ đỗ (6m²) cho mỗi căn hộ
    *   *Diện tích xe máy cần đáp ứng:* **${Math.round(result.requiredMotorbikeArea).toLocaleString()} m²** (tương đương **${result.requiredMotorbikeSpots}** chỗ đỗ xe máy)
*   **Tổng diện tích đỗ xe yêu cầu (Trên lý thuyết):** ${Math.round(result.totalParkingAreaPaper).toLocaleString()} m²
*   **Diện tích hầm thực tế cần thiết (Quy đổi hệ số 1.5):** **${Math.round(result.totalParkingAreaBasement).toLocaleString()} m²** (Đã nhân hệ số 1.5 cho diện tích vách cột, ram dốc, lối giao thông nội bộ)
*   **Diện tích sàn hầm tối đa (hệ số mật độ ${input.basementDensity}%):** ${Math.round(result.maxBasementFootprint).toLocaleString()} m²/sàn hầm
*   **Số tầng hầm tối thiểu yêu cầu (Tính toán kỹ thuật):** **${result.requiredBasementFloors} tầng hầm**
*   **Khuyến nghị số tầng hầm thiết kế:** **${result.recommendedBasementFloors} tầng hầm** (làm tròn lên để đảm bảo lưu thông và lắp đặt hạ tầng phụ trợ)

---

# 5. Đánh giá Thang thoát hiểm tối thiểu (QCVN 06:2022 / SĐ 01:2023)
Đáp ứng các tiêu chí an toàn phòng chống cháy nổ (PCCC) cho khối căn hộ/thương mại dịch vụ:
*   **Chiều cao PCCC công trình ($H_{pccc}$):** **${result.pcccHeight.toFixed(1)}m**
*   **Diện tích sàn tầng tháp điển hình ($A_{typ}$):** **${Math.round(result.typicalFloorArea).toLocaleString()} m²**
*   **Dân số quy đổi trung bình một tầng ($N_{floor}$):** **${Math.round(result.totalPopulation / input.towerFloors)} người/tầng** (${result.totalPopulation.toLocaleString()} cư dân / ${input.towerFloors} tầng)
*   **Bố trí hệ thống chữa cháy tự động (Sprinkler):** ${result.pcccHasSprinklers ? 'Có trang bị (Tối ưu tăng gấp đôi cự ly hành lang thoát nạn)' : 'Không trang bị'}
*   **Ước tính chiều dài hành lang tháp bộ thoát hiểm:** ~**${result.estBldgLength.toFixed(1)}m** (Với bề rộng khối sản tháp giả lập ${result.bldgWidthAssumed}m)
*   **Chỉ tiêu giới hạn khoảng cách hành lang cụt / giữa:** hành lang cụt tối đa **${result.maxDeadEndDistance}m**, hành lang giữa hai thang tối đa **${result.maxBetweenDistance}m** (Theo QCVN 06).
*   **Khả năng áp dụng 01 thang thoát hiểm bộ duy nhất:** ${result.singleStairAllowed ? '🟢 **ĐỦ ĐIỀU KIỆN (NGOẠI LỆ)**' : '🔴 **KHÔNG CÓ NGOẠI LỆ**'}
${result.singleStairAllowed ? '    * Dành cho dự án quy mô nhỏ, thỏa mãn đầy đủ các chỉ số an toàn cao.' : result.singleStairIssues.map(issue => `    * *Từ chối:* ${issue}`).join('\n')}
*   **Cần tối thiểu dựa trên diện tích khoang cháy / cự ly di chuyển thoát nạn:** **${result.minEscapeStairs} sảnh/buồng thang bộ thoát nạn**
    *   *Yêu cầu cụ thể:* Thang bộ phải được thiết kế dạng buồng thang không nhiễm khói (loại N1 hoặc N2/N3 có tạo áp suất dương, được cấp nguồn điện khẩn cấp độc lập).

---

# 6. Nhu cầu Thiết lập Hạ tầng Xã hội & Cây xanh Công cộng (QĐ Phân khu)
Tính toán tự động nhu cầu đất hạ tầng cần đáp ứng tương ứng với quy mô dân số **${result.totalPopulation.toLocaleString()} người** theo tiêu chuẩn QCVN 01:21/BXD và các tiêu chuẩn TCVN liên quan:
*   **Tổng diện tích đất công trình giáo dục tối thiểu (4 cấp):** **${Math.round(result.requiredEduLand).toLocaleString()} m²**
    *   *Trường Mầm non / Nhà trẻ (TCVN 3907:2021):* **${result.numPreschoolChildren} trẻ** (50 trẻ / 1.000 dân) x **${input.eduZone === 'compressed' ? '8' : '12'} m²/trẻ** = **${Math.round(result.requiredPreschoolLand).toLocaleString()} m²** (Vùng: *${input.eduZone === 'compressed' ? 'khu vực nén' : 'đô thị chuẩn'}*)
    *   *Trường Tiểu học (TCVN 8793:2021):* **${result.numPrimaryStudents} học sinh** (65 HS / 1.000 dân) x **${input.eduZone === 'compressed' ? '10' : '15'} m²/học sinh** = **${Math.round(result.requiredPrimaryLand).toLocaleString()} m²** (Vùng: *${input.eduZone === 'compressed' ? 'khu vực nén' : 'đô thị chuẩn'}*)
    *   *Trường THCS (TCVN 8794:2021):* **${result.numSecondaryStudents} học sinh** (55 HS / 1.000 dân) x **${input.eduZone === 'compressed' ? '10' : '15'} m²/học sinh** = **${Math.round(result.requiredSecondaryLand).toLocaleString()} m²** (Vùng: *${input.eduZone === 'compressed' ? 'khu vực nén' : 'đô thị chuẩn'}*)
    *   *Trường THPT (QCVN 01:21):* **${result.numHighSchoolStudents} học sinh** (40 HS / 1.000 dân) x **${input.eduZone === 'compressed' ? '10' : '15'} m²/học sinh** = **${Math.round(result.requiredHighSchoolLand).toLocaleString()} m²** (Vùng: *${input.eduZone === 'compressed' ? 'khu vực nén' : 'đô thị chuẩn'}*)
*   **Diện tích đất y tế công cộng tối thiểu (Trạm y tế):** **${Math.round(result.requiredGovLand).toLocaleString()} m²**
    *   *Tiêu chuẩn:* Tối thiểu 1 trạm y tế / đơn vị ở, quy mô tối thiểu **500 m²** (hoặc định mức tham chiếu 0.8 m²/người)
*   **Diện tích đất cây xanh đơn vị ở công cộng tối thiểu:** **${Math.round(result.requiredGreenLand).toLocaleString()} m²**
    *   *Tiêu chuẩn:* Tối thiểu **2.0 m²/người** (trong đó phần đất cây xanh sử dụng công cộng trong các nhóm nhà ở như vườn hoa, sân chơi nội khu phải đạt tối thiểu **1.0 m²/người**)
*   **Diện tích đất công trình văn hóa, thể dục thể thao, sân chơi tối thiểu:** **${Math.round(result.requiredCulturalLand).toLocaleString()} m²**
    *   *Tiêu chuẩn:* Tối thiểu **0.8 m²/người** (nhà văn hóa cấp khu vực, câu lạc bộ, sân tập ngoài trời...)
*   **Tổng diện tích đất hạ tầng xã hội và mảng xanh liên kết bắt buộc:** **${Math.round(result.requiredEduLand + result.requiredGovLand + result.requiredGreenLand + result.requiredCulturalLand).toLocaleString()} m²**
`;
}

/**
 * Searches for the maximum towerFloors count that keeps the Floor Area Ratio (FAR) <= maxFAR
 */
export function findOptimalTowerFloors(input: FSInput, maxFAR: number = 13.0): number {
  let optimalFloors = 1;
  let bestFAR = 0;
  
  // Iterate from 1 to 150 floors to find the largest floor count that results in FAR <= maxFAR
  for (let floors = 1; floors <= 150; floors++) {
    const simulatedInput = { ...input, towerFloors: floors };
    const result = calculateFS(simulatedInput);
    const far = result.totalGFA / input.landArea;
    if (far <= maxFAR) {
      if (far > bestFAR) {
        bestFAR = far;
        optimalFloors = floors;
      }
    } else {
      // Since GFA and FAR are monotonically increasing with tower floors, we can stop early
      break;
    }
  }
  return optimalFloors;
}

export interface ConflictWarning {
  id: string;
  severity: 'danger' | 'warning';
  title: string;
  message: string;
  legalRef: string;
  valueText: string;
  limitText: string;
}

export function checkConflicts(input: FSInput, result: FSResult): ConflictWarning[] {
  const warnings: ConflictWarning[] = [];

  // 1. Check Population against Subdivision Limit
  const maxPop = input.maxPopulationCap || Math.round(input.landArea * 0.4);
  if (result.totalPopulation > maxPop) {
    warnings.push({
      id: 'population_excess',
      severity: 'danger',
      title: '🚨 VƯỢT QUY MÔ DÂN SỐ PHÂN KHU',
      message: `Quy mô dân số quy đổi của dự án (${result.totalPopulation.toLocaleString()} người) đã vượt ngưỡng cho phép theo phê duyệt quy hoạch phân khu (${maxPop.toLocaleString()} người). Điều này sẽ bị bác hồ sơ thiết kế cơ sở hoặc buộc phải bồi hoàn quỹ đất công cộng ngoại khu rất lớn.`,
      legalRef: 'Quy hoạch Phân khu & QCVN 01:2021/BXD',
      valueText: `${result.totalPopulation.toLocaleString()} người`,
      limitText: `${maxPop.toLocaleString()} người`
    });
  }

  // 2. Check Small Apartments Ratio (< 45m²)
  let smallRatio = 0;
  if (input.useDetailedMix && input.bedroomMix && input.bedroomMix.length > 0) {
    const totalRatio = input.bedroomMix.reduce((sum, item) => sum + item.ratio, 0) || 100;
    const smallBedroomRatioSum = input.bedroomMix
      .filter(item => item.avgArea < 45)
      .reduce((sum, item) => sum + item.ratio, 0);
    smallRatio = (smallBedroomRatioSum / totalRatio) * 100;
  } else {
    if (input.avgApartmentArea < 45) {
      smallRatio = 100;
    }
  }

  if (smallRatio > 25) {
    warnings.push({
      id: 'small_apartment_ratio',
      severity: 'danger',
      title: '🚨 VƯỢT TỶ LỆ CĂN HỘ NHỎ QCVN 04',
      message: `Tỷ lệ căn hộ thương mại có diện tích nhỏ (< 45 m²) chiếm tới ${smallRatio.toFixed(1)}% tổng số căn hộ, vượt giới hạn trần cho phép tối đa 25% đối với dự án nhà ở thương mại thông thường.`,
      legalRef: 'QCVN 04:2021/BXD (Khoản 2.2.4)',
      valueText: `${smallRatio.toFixed(1)}%`,
      limitText: 'Tối đa 25%'
    });
  }

  // 3. Tower density exceeds QCVN allowed limit
  if (input.towerDensityProposed > result.interpolatedMaxDensity) {
    warnings.push({
      id: 'tower_density_excess',
      severity: 'danger',
      title: '🚨 VƯỢT TRẦN MẬT ĐỘ XÂY DỰNG KHỐI THÁP',
      message: `Mật độ xây dựng khối tháp đề xuất ${input.towerDensityProposed}% lớn hơn trần mật độ tối đa cho phép ${result.interpolatedMaxDensity}% được nội suy tuyến tính theo diện tích khu đất và chiều cao công trình.`,
      legalRef: 'QCVN 01:2021/BXD (Bảng 2.8)',
      valueText: `${input.towerDensityProposed}%`,
      limitText: `${result.interpolatedMaxDensity}%`
    });
  }

  return warnings;
}

