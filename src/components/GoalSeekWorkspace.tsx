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
  Sparkles,
  Users,
  Briefcase,
  TrendingDown,
  Compass,
  AlertCircle,
  Home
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
  onChangeLandArea?: (val: number) => void;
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

  // Dynamic Locality Parking requirements
  requiredResiParkingArea: number;
  requiredCommParkingArea: number;
  totalParkingAreaNeeded: number;
  resiCarParkingSlots: number;
  resiMotorbikeSlots: number;
  commCarParkingSlots: number;
  commMotorbikeSlots: number;
  totalCalculatedCarSlots: number;
  totalCalculatedMotorbikeSlots: number;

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
  onChangeLandArea,
  initialProjectType = 'chung_cu',
  initialLocality = 'qcvn',
  initialBasementDensity = 90
}: GoalSeekWorkspaceProps) {
  
  // Tab control
  const [activeTab, setActiveTab] = useState<'plan_1_2000' | 'target_apartments'>('plan_1_2000');

  // Common inputs and state
  const [landArea, setLandArea] = useState<number>(initialLandArea);
  const [projectType, setProjectType] = useState<ProjectType>(initialProjectType);
  const [locality, setLocality] = useState<LocalityType>(initialLocality);
  const [basementDensity, setBasementDensity] = useState<number>(initialBasementDensity);
  const [targetAvgArea, setTargetAvgArea] = useState<number>(75);
  const [efficiencyRate, setEfficiencyRate] = useState<number>(78);

  // ==========================================
  // TAB 1: 1/2000 ZONING REVERSE PLANNING STATE
  // ==========================================
  const [maxDensityLimit, setMaxDensityLimit] = useState<number>(40);        // Mật độ xây dựng (%)
  const [maxFloorsLimit, setMaxFloorsLimit] = useState<number>(25);          // Số tầng cao tối đa
  const [maxFARLimit1_2000, setMaxFARLimit1_2000] = useState<number>(8.5);   // Hệ số sử dụng đất (Tổng FAR)
  const [maxCommFAR, setMaxCommFAR] = useState<number>(2.0);                 // Hệ số sử dụng đất Thương mại (FAR TMDV)
  const [maxPopulation1_2000, setMaxPopulation1_2000] = useState<number>(2200); // Dân số tối đa (người)
  
  // Single Tower Footprint variables
  const [towerLength, setTowerLength] = useState<number>(40);  // Chiều dài tháp (m)
  const [towerWidth, setTowerWidth] = useState<number>(20);    // Chiều rộng tháp (m)
  const [commercialUtilization, setCommercialUtilization] = useState<number>(100); // % khai thác TMDV tối đa, default 100%

  // Manual Tower overrides to satisfy "thêm phương án để có thể tăng giảm số lượng tầng ở các tháp"
  const [towerFloorOverrides, setTowerFloorOverrides] = useState<Record<string, { resiFloors: number; commFloors: number }>>({});

  // Reset custom overrides when parameters dictate new automatic base conditions
  useEffect(() => {
    setTowerFloorOverrides({});
  }, [landArea, maxFARLimit1_2000, maxCommFAR, maxPopulation1_2000, towerLength, towerWidth]);

  // ==========================================
  // TAB 2: ORIGINAL TARGET APARTMENTS STATE
  // ==========================================
  const [targetApartments, setTargetApartments] = useState<number>(800);
  const [maxFAR, setMaxFAR] = useState<number>(10.0);
  const [podiumFloors, setPodiumFloors] = useState<number>(3);
  const [podiumDensityProposed, setPodiumDensityProposed] = useState<number>(40);
  const [selectedBlocks, setSelectedBlocks] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true
  });
  const [sortStrategy, setSortStrategy] = useState<'floors_asc' | 'density_asc' | 'far_asc' | 'hầm_asc'>('floors_asc');

  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);

  // Briefly trigger solver loading animation during parameter changes for crisp feedback
  useEffect(() => {
    setIsSolving(true);
    const timer = setTimeout(() => setIsSolving(false), 200);
    return () => clearTimeout(timer);
  }, [
    landArea, projectType, locality, basementDensity, targetApartments, targetAvgArea, 
    efficiencyRate, maxFAR, podiumFloors, podiumDensityProposed, maxDensityLimit, 
    maxFloorsLimit, maxFARLimit1_2000, maxCommFAR, maxPopulation1_2000, towerLength, 
    towerWidth, commercialUtilization, activeTab
  ]);

  // Sync initial values from parent props
  useEffect(() => {
    setLandArea(initialLandArea);
    setProjectType(initialProjectType);
    setLocality(initialLocality);
    setBasementDensity(initialBasementDensity);
  }, [initialLandArea, initialProjectType, initialLocality, initialBasementDensity]);

  const toggleBlockFilter = (b: number) => {
    setSelectedBlocks(prev => ({ ...prev, [b]: !prev[b] }));
  };

  // ==========================================
  // MATHEMATICAL SOLVER FOR TAB 1: 1/2000
  // ==========================================
  const zoningResults1_2000 = useMemo(() => {
    const singleTowerFootprint = towerLength * towerWidth;
    
    // Total Maximum GFA Allowed by 1/2000 Zoning
    const allowedTotalGFA = landArea * maxFARLimit1_2000;
    const allowedCommGFA = landArea * maxCommFAR;
    const allowedResiFAR = Math.max(0, maxFARLimit1_2000 - maxCommFAR);
    const allowedResiGFA = landArea * allowedResiFAR;

    // Calculate Residential demand backwards from the Population Limit:
    // Vietnam average people/apartment = 3.5. So apartments allowed by population = maxPopulation1_2000 / 3.5
    const computedMaxApartments = Math.max(0, Math.floor(maxPopulation1_2000 / 3.5));
    // Required Net Saleable Area (Nett Saleable Residential Area)
    const requiredResiNSA = computedMaxApartments * targetAvgArea;
    // Required Residential Gross Floor Area (GFA) incorporating physical efficiency
    const requiredResiGFAByPop = requiredResiNSA / (efficiencyRate / 100);

    // Final Residential GFA to construct is capped by either the maximum FAR or population limit
    const finalResiGFA = Math.min(allowedResiGFA, requiredResiGFAByPop);
    const isLimitedByPop = requiredResiGFAByPop < allowedResiGFA;

    // Commercial GFA to design based on utilization coefficient
    const finalCommGFA = allowedCommGFA * (commercialUtilization / 100);

    // Base automatic GFA actually designed/constructed
    const baseDesignedTotalGFA = finalResiGFA + finalCommGFA;
    const baseFAR = baseDesignedTotalGFA / landArea;

    // Convert GFA to equivalent number of floorplates
    const totalRequiredFloors = Math.ceil(baseDesignedTotalGFA / singleTowerFootprint);
    const resiFloorsRequired = Math.ceil(finalResiGFA / singleTowerFootprint);
    const commFloorsRequired = Math.ceil(finalCommGFA / singleTowerFootprint);

    // Determine the number of towers needed to respect height limit
    const calculatedNumTowers = Math.ceil(totalRequiredFloors / maxFloorsLimit) || 1;

    // Distribute overall required floors among calculated towers as evenly as possible to avoid awkward visual differences
    const floorCapacityDistribution = Array.from({ length: calculatedNumTowers }, (_, idx) => {
      const baseFloors = Math.floor(totalRequiredFloors / calculatedNumTowers);
      const remainder = totalRequiredFloors % calculatedNumTowers;
      return baseFloors + (idx < remainder ? 1 : 0);
    });

    // Distribute Residential and Commercial floors across those towers:
    // Prioritize packing residential floors together in separate dedicated towers (gộp căn hộ)
    let tempResiFloorsRemaining = resiFloorsRequired;
    let tempCommFloorsRemaining = commFloorsRequired;

    const towers = floorCapacityDistribution.map((capacity, idx) => {
      const towerId = `tower-${idx + 1}`;
      
      const defaultResiAllocated = Math.min(tempResiFloorsRemaining, capacity);
      tempResiFloorsRemaining -= defaultResiAllocated;

      const defaultCommAllocated = Math.min(tempCommFloorsRemaining, capacity - defaultResiAllocated);
      tempCommFloorsRemaining -= defaultCommAllocated;

      // Apply state-based overrides if configured
      const override = towerFloorOverrides[towerId];
      const resiAllocated = override !== undefined ? override.resiFloors : defaultResiAllocated;
      const commAllocated = override !== undefined ? override.commFloors : defaultCommAllocated;

      const totalFloors = resiAllocated + commAllocated;
      const isHeightExceeded = totalFloors > maxFloorsLimit;

      let usageText = '';
      if (resiAllocated > 0 && commAllocated > 0) {
        usageText = `Hỗn hợp: ${resiAllocated}T Ở + ${commAllocated}T TM`;
      } else if (resiAllocated > 0) {
        usageText = `Thuần Ở: ${resiAllocated} tầng căn hộ`;
      } else if (commAllocated > 0) {
        usageText = `Thuần TMDV: ${commAllocated} tầng TMDV`;
      } else {
        usageText = `Tháp dự phòng (0 tầng)`;
      }

      return {
        id: towerId,
        name: `Tháp ${idx + 1}`,
        totalFloors,
        resiFloors: resiAllocated,
        commFloors: commAllocated,
        isHeightExceeded,
        usageText,
        gfa: totalFloors * singleTowerFootprint,
        resiGfa: resiAllocated * singleTowerFootprint,
        commGfa: commAllocated * singleTowerFootprint,
        hasOverride: override !== undefined
      };
    });

    // Verification and compliance warnings ("phần nào bị lố highlight đỏ")
    const totalRepresentedFootprint = calculatedNumTowers * singleTowerFootprint;
    const actualCoverageDensity = (totalRepresentedFootprint / landArea) * 100;
    
    // Dynamic designed totals based on custom / adjusted towers count
    const totalCustomResiGFA = towers.reduce((sum, t) => sum + t.resiGfa, 0);
    const totalCustomCommGFA = towers.reduce((sum, t) => sum + t.commGfa, 0);
    const actualDesignedTotalGFA = totalCustomResiGFA + totalCustomCommGFA;
    const actualFAR = actualDesignedTotalGFA / landArea;

    // Derived residential NSA and apartments count
    const actualResiNSA = totalCustomResiGFA * (efficiencyRate / 100);
    const actualApartments = Math.max(0, Math.floor(actualResiNSA / targetAvgArea));
    const actualPopulation = Math.round(actualApartments * 3.5);

    const exceededDensity = actualCoverageDensity > maxDensityLimit;
    const exceededHeight = towers.some(t => t.totalFloors > maxFloorsLimit);
    const exceededFAR = actualFAR > maxFARLimit1_2000;
    const landTooSmall = totalRepresentedFootprint > landArea;

    // -------------------------------------------------------------
    // DYNAMIC LOCAL PARKING COMPLIANCE CALCULATOR (NSA BASED)
    // -------------------------------------------------------------
    // Locality-specific parking coefficients
    let resiParkingRateNSA = 0.20;       // QCVN: 20m² per 100m² NSA
    let commParkingRateGFA = 0.15;       // QCVN: 15m² per 100m² GFA
    let resiMinMotorbikePerUnit = 2.0;    // QCVN: 2 motorbikes/unit = 6m²/unit

    if (locality === 'tphcm') {
      resiParkingRateNSA = 0.25;         // HCMC higher standard: 25m² per 100m² NSA
      commParkingRateGFA = 0.20;         // HCMC higher commercial: 20m² per 100m² GFA
      resiMinMotorbikePerUnit = 2.5;     // HCMC high motorbike density: 2.5 motorbikes/unit = 7.5m²/unit
    } else if (locality === 'dong_nai') {
      resiParkingRateNSA = 0.18;         // Dong Nai standard: 18m² per 100m² NSA
      commParkingRateGFA = 0.12;         // Dong Nai commercial: 12m² per 100m² GFA
      resiMinMotorbikePerUnit = 1.5;     // Dong Nai: 1.5 motorbikes/unit = 4.5m²/unit
    }

    // 1. Residential (Ở) parking guidelines based on Selected Locality Rules
    const requiredResiParkingArea = actualResiNSA * resiParkingRateNSA;
    // Motorbikes standard demand (each space is 3m² gross including driveway)
    const resiMotorbikeSlots = Math.round(actualApartments * resiMinMotorbikePerUnit);
    const resiMotorbikeArea = resiMotorbikeSlots * 3;
    // Remainder area is allocated to Cars (each car space is 25m² gross including driveway/structure)
    const resiCarArea = Math.max(requiredResiParkingArea * 0.40, requiredResiParkingArea - resiMotorbikeArea);
    const resiCarParkingSlots = Math.max(0, Math.round(resiCarArea / 25));

    // Recomputed actual physical area to construct for residential parking
    const actualResiParkingAreaAllocated = (resiCarParkingSlots * 25) + (resiMotorbikeSlots * 3);

    // 2. Commercial (Khối đế TMDV) parking guidelines based on Selected Locality Rules
    const requiredCommParkingArea = totalCustomCommGFA * commParkingRateGFA;
    // Commercial allocation: 70% Cars, 30% Motorbikes
    const commCarParkingSlots = Math.max(0, Math.round((requiredCommParkingArea * 0.70) / 25));
    const commMotorbikeSlots = Math.max(0, Math.round((requiredCommParkingArea * 0.30) / 3));
    const actualCommParkingAreaAllocated = (commCarParkingSlots * 25) + (commMotorbikeSlots * 3);

    const totalParkingAreaNeeded = actualResiParkingAreaAllocated + actualCommParkingAreaAllocated;
    const totalCalculatedCarSlots = resiCarParkingSlots + commCarParkingSlots;
    const totalCalculatedMotorbikeSlots = resiMotorbikeSlots + commMotorbikeSlots;

    const maxBasementLimitOnLand = landArea * (basementDensity / 100);
    // 1.3 physical geometry efficiency multiplier for structural columns, ramp lanes & lobbies in realistic construction
    const basementFloorsNeeded = (totalParkingAreaNeeded * 1.3) / maxBasementLimitOnLand;

    return {
      allowedTotalGFA,
      allowedCommGFA,
      allowedResiFAR,
      allowedResiGFA,
      computedMaxApartments: actualApartments,
      requiredResiNSA: actualResiNSA,
      requiredResiGFAByPop,
      finalResiGFA: totalCustomResiGFA,
      isLimitedByPop,
      finalCommGFA: totalCustomCommGFA,
      actualDesignedTotalGFA,
      actualFAR,
      totalRequiredFloors: towers.reduce((sum, t) => sum + t.totalFloors, 0),
      resiFloorsRequired: towers.reduce((sum, t) => sum + t.resiFloors, 0),
      commFloorsRequired: towers.reduce((sum, t) => sum + t.commFloors, 0),
      calculatedNumTowers,
      towers,
      singleTowerFootprint,
      actualCoverageDensity,
      
      // Violations
      exceededDensity,
      exceededHeight,
      exceededFAR,
      landTooSmall,
      
      // Detailed parking statistics
      requiredResiParkingArea,
      requiredCommParkingArea,
      totalParkingAreaNeeded,
      resiCarParkingSlots,
      resiMotorbikeSlots,
      commCarParkingSlots,
      commMotorbikeSlots,
      totalCalculatedCarSlots,
      totalCalculatedMotorbikeSlots,
      
      maxBasementLimitOnLand,
      basementFloorsNeeded,
    };
  }, [
    landArea, maxDensityLimit, maxFloorsLimit, maxFARLimit1_2000, maxCommFAR, 
    maxPopulation1_2000, towerLength, towerWidth, targetAvgArea, efficiencyRate, 
    commercialUtilization, basementDensity, locality
  ]);

  // ==========================================
  // MATHEMATICAL SOLVER FOR TAB 2: GRID SCENARIOS
  // ==========================================
  const scenarios = useMemo<GoalSeekScenario[]>(() => {
    const list: GoalSeekScenario[] = [];
    const podiumFloorHeight = 4.5;
    const towerFloorHeight = 3.2;

    const requiredNSA = targetApartments * targetAvgArea;
    const requiredResidentialGFA = requiredNSA / (efficiencyRate / 100);

    // Grid Search over Blocks (1 to 4) and Tower Floors (6 to 60)
    for (let b = 1; b <= 4; b++) {
      if (!selectedBlocks[b]) continue;

      for (let floors = 6; floors <= 60; floors++) {
        const totalHeight = (podiumFloors * podiumFloorHeight) + (floors * towerFloorHeight);
        
        const qcvnLimit = calculateQCVNDensity(landArea, totalHeight, projectType);
        const maxTowerDensityLimit = qcvnLimit.density;

        const requiredTowerDensity = (requiredResidentialGFA / (landArea * floors)) * 100;
        const isValid = requiredTowerDensity >= 10 && requiredTowerDensity <= maxTowerDensityLimit;
        
        if (!isValid) continue;

        const footprintTotal = landArea * (requiredTowerDensity / 100);
        const footprintPerBlock = footprintTotal / b;

        // Realistic footprint range for a standard residential tower
        if (footprintPerBlock < 300 || footprintPerBlock > 2200) continue;

        const podiumGFA = landArea * (podiumDensityProposed / 100) * podiumFloors;
        const totalGFA = podiumGFA + requiredResidentialGFA;
        const far = totalGFA / landArea;

        if (far > maxFAR + 3.0) continue;

        const avgPeoplePerApartment = locality === 'tphcm' ? 3.5 : locality === 'dong_nai' ? 3.53 : 3.5;
        const totalPopulation = Math.round(targetApartments * avgPeoplePerApartment);

        const requiredEduLand = totalPopulation * 2.7;
        const requiredGreenLand = totalPopulation * 2.0;
        const requiredGovLand = totalPopulation * 0.8;
        const requiredCulturalLand = totalPopulation * 0.8;

        // Locality-specific parking coefficients
        let resiParkingRateNSA = 0.20;       // QCVN: 20m² per 100m² NSA
        let commParkingRateGFA = 0.15;       // QCVN: 15m² per 100m² GFA
        let resiMinMotorbikePerUnit = 2.0;    // QCVN: 2 motorbikes/unit = 6m²/unit

        if (locality === 'tphcm') {
          resiParkingRateNSA = 0.25;         // HCMC higher standard: 25m² per 100m² NSA
          commParkingRateGFA = 0.20;         // HCMC higher commercial: 20m² per 100m² GFA
          resiMinMotorbikePerUnit = 2.5;     // HCMC high motorbike density: 2.5 motorbikes/unit = 7.5m²/unit
        } else if (locality === 'dong_nai') {
          resiParkingRateNSA = 0.18;         // Dong Nai standard: 18m² per 100m² NSA
          commParkingRateGFA = 0.12;         // Dong Nai commercial: 12m² per 100m² GFA
          resiMinMotorbikePerUnit = 1.5;     // Dong Nai: 1.5 motorbikes/unit = 4.5m²/unit
        }

        // 1. Residential (Ở) parking guidelines based on Selected Locality Rules
        const requiredResiParkingArea = requiredNSA * resiParkingRateNSA;
        const resiMotorbikeSlots = Math.round(targetApartments * resiMinMotorbikePerUnit);
        const resiMotorbikeArea = resiMotorbikeSlots * 3;
        const resiCarArea = Math.max(requiredResiParkingArea * 0.40, requiredResiParkingArea - resiMotorbikeArea);
        const resiCarParkingSlots = Math.max(0, Math.round(resiCarArea / 25));
        const actualResiParkingAreaAllocated = (resiCarParkingSlots * 25) + (resiMotorbikeSlots * 3);

        // 2. Commercial (Khối đế TMDV) parking guidelines based on Selected Locality Rules (podium is commercial)
        const requiredCommParkingArea = podiumGFA * commParkingRateGFA;
        const commCarParkingSlots = Math.max(0, Math.round((requiredCommParkingArea * 0.70) / 25));
        const commMotorbikeSlots = Math.max(0, Math.round((requiredCommParkingArea * 0.30) / 3));
        const actualCommParkingAreaAllocated = (commCarParkingSlots * 25) + (commMotorbikeSlots * 3);

        // Total Parking Area needed
        const totalParkingAreaNeeded = actualResiParkingAreaAllocated + actualCommParkingAreaAllocated;
        const totalCalculatedCarSlots = resiCarParkingSlots + commCarParkingSlots;
        const totalCalculatedMotorbikeSlots = resiMotorbikeSlots + commMotorbikeSlots;

        const maxBasementFootprint = landArea * (basementDensity / 100);
        // Using a 1.3 physical geometry efficiency multiplier for structural columns, ramp lanes & lobbies in realistic construction
        const requiredBasementFloors = (totalParkingAreaNeeded * 1.3) / maxBasementFootprint;
        const recommendedBasementFloors = Math.ceil(requiredBasementFloors);

        let rating: 'easy' | 'medium' | 'hard' = 'easy';
        if (far > maxFAR || requiredTowerDensity > maxTowerDensityLimit - 2 || floors > 40) {
          rating = 'hard';
        } else if (far > maxFAR * 0.8 || requiredTowerDensity > maxTowerDensityLimit - 6 || floors > 30) {
          rating = 'medium';
        }

        let blockFeasibilityText = '';
        if (footprintPerBlock < 500) {
          blockFeasibilityText = `Diện tích sàn tháp thon gọn (~${Math.round(footprintPerBlock)}m²/tháp). Phù hợp tối ưu hóa cho phân khúc căn hộ cao cấp hoặc tháp boutique.`;
        } else if (footprintPerBlock <= 1000) {
          blockFeasibilityText = `Diện tích sàn tháp thô tiêu chuẩn (~${Math.round(footprintPerBlock)}m²/tháp). Phù hợp bố trí lõi thang tập trung, mật độ căn hộ lý tưởng.`;
        } else {
          blockFeasibilityText = `Diện tích sàn tháp rộng (~${Math.round(footprintPerBlock)}m²/tháp). Đòi hỏi thiết kế xẻ khe thông gió tự nhiên, giếng trời hoặc chuyển đổi tháp dạng chữ L/U/T.`;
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
          // Backward compatibility mappings
          requiredCarArea: resiCarArea,
          requiredMotorbikeArea: resiMotorbikeArea,
          totalParkingAreaBasement: totalParkingAreaNeeded * 1.3,
          requiredBasementFloors,
          recommendedBasementFloors,
          // Newly added dynamic fields
          requiredResiParkingArea,
          requiredCommParkingArea,
          totalParkingAreaNeeded,
          resiCarParkingSlots,
          resiMotorbikeSlots,
          commCarParkingSlots,
          commMotorbikeSlots,
          totalCalculatedCarSlots,
          totalCalculatedMotorbikeSlots,
          // Infrastructure mappings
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

    // Sort order
    return list.sort((a, b) => {
      if (sortStrategy === 'floors_asc') return a.towerFloors - b.towerFloors;
      if (sortStrategy === 'density_asc') return a.towerDensityProps - b.towerDensityProps;
      if (sortStrategy === 'far_asc') return a.far - b.far;
      if (sortStrategy === 'hầm_asc') return a.requiredBasementFloors - b.requiredBasementFloors;
      return 0;
    });
  }, [
    selectedBlocks, podiumFloors, podiumDensityProposed, landArea, projectType, 
    locality, targetApartments, targetAvgArea, efficiencyRate, maxFAR, basementDensity, sortStrategy
  ]);

  // Handle default scenario selection on mount/recalculate
  useEffect(() => {
    if (scenarios.length > 0 && (!selectedScenarioId || !scenarios.some(s => s.id === selectedScenarioId))) {
      setSelectedScenarioId(scenarios[0].id);
    }
  }, [scenarios, selectedScenarioId]);

  const activeScenario = scenarios.find(s => s.id === selectedScenarioId) || null;

  // Handler to apply computed 1/2000 results directly to the Main appraisal report
  const apply1_2000PresetToMain = () => {
    const maxFloors = Math.max(...zoningResults1_2000.towers.map(t => t.totalFloors), 0);
    onApplyPreset({
      projectName: `PA Quy Hoạch Tối Ưu (${zoningResults1_2000.calculatedNumTowers} Tháp)`,
      landArea,
      projectType,
      locality,
      podiumFloors: 0, // Solved totally as tower layers
      towerFloors: maxFloors,
      podiumDensityProposed: maxDensityLimit,
      towerDensityProposed: zoningResults1_2000.actualCoverageDensity,
      efficiencyRate,
      avgApartmentArea: targetAvgArea,
      basementDensity
    });
  };

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto p-4 md:p-6 bg-slate-50 animate-fade-in font-sans">
      
      {/* Workspace top options */}
      <div className="flex justify-center border-b border-slate-200 mb-6 bg-white p-2 rounded-none shadow-none">
        <div className="flex space-x-1.5 w-full max-w-2xl">
          <button
            onClick={() => setActiveTab('plan_1_2000')}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wide transition-all rounded-none ${activeTab === 'plan_1_2000' ? 'bg-[#0056b3] text-white shadow-none' : 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            <Compass className="w-4 h-4" />
            1. Thông Số Đầu Vào (Đề Bài)
          </button>
          
          <button
            onClick={() => setActiveTab('target_apartments')}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wide transition-all rounded-none ${activeTab === 'target_apartments' ? 'bg-[#0056b3] text-white shadow-none' : 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            <Sliders className="w-4 h-4" />
            2. Quy Hoạch Ngược Theo Mục Tiêu Căn Hộ
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* =======================================================
            LEFT COLUMN: ZONING & DESIGN INPUTS
            ======================================================= */}
        <div className="lg:col-span-4 bg-white p-5 flex flex-col gap-5 rounded-none border border-slate-200 shadow-none lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto pr-1">
          
          <div className="flex items-center gap-2 pb-3 border-b border-[#dee2e6]">
            <RefreshCw className="w-5 h-5 text-[#0056b3] shrink-0" />
            <div>
              <span className="text-[10px] uppercase font-mono font-bold text-[#6c757d]">Giải thuật tính ngược tối ưu hóa</span>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1a1a1a]">
                {activeTab === 'plan_1_2000' ? 'Thông Số Đầu Vào (Đề Bài)' : 'Tìm Phương Án Quy Hoạch'}
              </h3>
            </div>
          </div>

          <div className="space-y-4">

            {/* TAB 1: URBAN PLANNING INPUTS */}
            {activeTab === 'plan_1_2000' && (
              <>
                {/* Section A: Land & Legal Info */}
                <div className="p-3 bg-slate-50 border border-slate-200 space-y-3 rounded">
                  <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#1a1a1a] flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5 text-[#0056b3]" />
                    THÔNG SỐ ĐẦU VÀO (ĐỀ BÀI) & CHỈ TIÊU KHU ĐẤT
                  </h4>

                  <div className="flex flex-col">
                    <label className="text-[9px] uppercase font-bold text-slate-650 mb-1">Quy mô diện tích đất (m²)</label>
                    <input 
                      type="number"
                      min="50"
                      max="1000000"
                      step="any"
                      className="bg-white border border-slate-200 px-3 py-1.5 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-[#0056b3]"
                      value={landArea}
                      onChange={(e) => {
                        const val = Math.max(10, parseFloat(e.target.value) || 0);
                        setLandArea(val);
                        onChangeLandArea?.(val);
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-650 mb-1">Mật độ XD tối đa (%)</label>
                      <input 
                        type="number"
                        min="10" max="80"
                        className="bg-white border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold"
                        value={maxDensityLimit}
                        onChange={(e) => setMaxDensityLimit(Math.min(100, Math.max(5, parseInt(e.target.value) || 0)))}
                      />
                    </div>
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-650 mb-1">Cao tối đa (Tầng)</label>
                      <input 
                        type="number"
                        min="2" max="100"
                        className="bg-white border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold"
                        value={maxFloorsLimit}
                        onChange={(e) => setMaxFloorsLimit(Math.min(120, Math.max(1, parseInt(e.target.value) || 0)))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-650 mb-1">Hệ số tổng (FAR)</label>
                      <input 
                        type="number" step="0.1"
                        className="bg-white border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold text-[#0056b3]"
                        value={maxFARLimit1_2000}
                        onChange={(e) => setMaxFARLimit1_2000(Math.max(0.1, parseFloat(e.target.value) || 0))}
                      />
                    </div>
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-650 mb-1">Hệ số TMDV (FAR TM)</label>
                      <input 
                        type="number" step="0.1"
                        className="bg-white border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold text-indigo-700"
                        value={maxCommFAR}
                        onChange={(e) => setMaxCommFAR(Math.min(maxFARLimit1_2000, Math.max(0, parseFloat(e.target.value) || 0)))}
                      />
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center text-[10px] text-slate-500">
                    <span>Hệ số sử dụng đất ở (FAR Ở):</span>
                    <strong className="font-mono text-cyan-700">{(maxFARLimit1_2000 - maxCommFAR).toFixed(2)} lần</strong>
                  </div>
                </div>

                {/* Section B: Population & Products */}
                <div className="p-3 bg-white border border-slate-200 space-y-3 rounded">
                  <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#495057] flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    CHỈ TIÊU DÂN SỐ & SẢN PHẨM KHỐI THÁP
                  </h4>

                  <div className="flex flex-col">
                    <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Dân số tối đa (Người)</label>
                    <input 
                      type="number"
                      min="100" max="100000" step="50"
                      className="bg-[#f8f9fa] border border-slate-200 px-3 py-1.5 text-xs font-mono font-bold text-emerald-700 focus:bg-white focus:outline-none"
                      value={maxPopulation1_2000}
                      onChange={(e) => setMaxPopulation1_2000(Math.max(10, parseInt(e.target.value) || 0))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">DT Căn hộ TB (m²)</label>
                      <input 
                        type="number"
                        className="bg-[#f8f9fa] border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold"
                        value={targetAvgArea}
                        onChange={(e) => setTargetAvgArea(Math.max(20, parseInt(e.target.value) || 0))}
                      />
                    </div>
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-[#6c757d] mb-1">Hiệu suất sàn (%)</label>
                      <input 
                        type="number"
                        className="bg-[#f8f9fa] border border-slate-200 px-2 py-1.5 text-xs font-mono font-bold"
                        value={efficiencyRate}
                        onChange={(e) => setEfficiencyRate(Math.min(99, Math.max(40, parseInt(e.target.value) || 0)))}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col pt-1">
                    <div className="flex justify-between items-center text-[9px] text-[#6c757d]">
                      <span>Khai thác mảng TMDV:</span>
                      <strong className="font-mono text-indigo-700">{commercialUtilization}%</strong>
                    </div>
                    <input 
                      type="range" min="0" max="100" step="5"
                      className="w-full accent-indigo-600 mt-1 cursor-pointer"
                      value={commercialUtilization}
                      onChange={(e) => setCommercialUtilization(parseInt(e.target.value))}
                    />
                  </div>
                </div>

                {/* Section C: Single Tower Footprint Design */}
                <div className="p-3 bg-white border border-slate-200 space-y-3 rounded">
                  <h4 className="text-[10px] uppercase tracking-wider font-extrabold text-[#495057] flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-yellow-600" />
                    KÍCH THƯỚC CHÂN ĐẾ ĐIỂN HÌNH (FOOTPRINT)
                  </h4>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-500 mb-1">Chiều dài tháp (m)</label>
                      <input 
                        type="number"
                        className="bg-[#f8f9fa] border border-slate-[200] px-2 py-1.5 text-xs font-mono font-bold"
                        value={towerLength}
                        onChange={(e) => setTowerLength(Math.max(1, parseInt(e.target.value) || 0))}
                      />
                    </div>
                    <div className="flex flex-col">
                      <label className="text-[9px] uppercase font-bold text-slate-500 mb-1">Chiều rộng tháp (m)</label>
                      <input 
                        type="number"
                        className="bg-[#f8f9fa] border border-slate-[200] px-2 py-1.5 text-xs font-mono font-bold"
                        value={towerWidth}
                        onChange={(e) => setTowerWidth(Math.max(1, parseInt(e.target.value) || 0))}
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-150 text-[10.5px] flex justify-between font-bold text-slate-700">
                    <span>Diện tích 1 sàn tháp:</span>
                    <span className="font-mono text-teal-700">{(towerLength * towerWidth).toLocaleString()} m²</span>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: ORIGINAL TARGET APARTMENTS INPUTS */}
            {activeTab === 'target_apartments' && (
              <>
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
                        min="50"
                        max="1000000"
                        step="any"
                        className="bg-[#f8f9fa] border border-[#dee2e6] px-2.5 py-1 text-xs font-bold font-mono focus:bg-white focus:outline-none"
                        value={landArea}
                        onChange={(e) => {
                          const val = Math.max(10, parseFloat(e.target.value) || 0);
                          setLandArea(val);
                          onChangeLandArea?.(val);
                        }}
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

                  <div className="grid grid-cols-2 gap-3">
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
              </>
            )}

          </div>
        </div>

        {/* =======================================================
            RIGHT COLUMN: SOLUTIONS GRAPHICS & FEASIBILITY REPORTS
            ======================================================= */}
        <div className="lg:col-span-8 flex flex-col gap-6 lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto pr-2 custom-scrollbar">
          
          {/* RENDER VIEW FOR TAB 1: 1/2000 MULTI-TOWER SOLVER */}
          {activeTab === 'plan_1_2000' && (
            <div className="bg-white p-6 rounded-none border border-slate-200 flex flex-col gap-6 shadow-none">
              
              <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[#dee2e6] pb-3 gap-3">
                <div className="text-left">
                  <span className="text-[10px] uppercase font-bold font-mono text-[#0056b3]">Phân tích thông số đầu vào & phân bổ tháp</span>
                  <h4 className="text-sm font-extrabold pb-0.5 text-slate-900 uppercase">
                    Kết Quả Thiết Kế Khối Tháp Tròn Vẹn ({zoningResults1_2000.calculatedNumTowers} Tháp)
                  </h4>
                </div>

                <button
                  onClick={apply1_2000PresetToMain}
                  className="bg-[#0056b3] hover:bg-[#004085] text-white shrink-0 px-4 py-2 font-bold uppercase tracking-wider text-[10.5px] cursor-pointer flex items-center justify-center gap-1.5 transition-all shadow-none rounded-none border border-[#0056b3]"
                >
                  <span>Áp Dụng PA Lên Báo Cáo Chính</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* VIOLATION HIGHLIGHT MESSAGES BOX (Requirement 5) */}
              {(zoningResults1_2000.exceededDensity || zoningResults1_2000.exceededHeight || zoningResults1_2000.exceededFAR || zoningResults1_2000.landTooSmall) && (
                <div className="bg-rose-50 border border-rose-300 p-4 rounded-none flex flex-col gap-2 shadow-none">
                  <span className="text-rose-800 text-xs font-extrabold uppercase flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 animate-pulse" />
                    CẢNH BÁO BỊ LỐ CHỈ TIÊU (VIOLATION HIGHLIGHTS REVEALED)
                  </span>
                  <p className="text-[11px] text-rose-700 leading-snug">
                    Hệ thống phát hiện phương án hình học tháp quy đổi bị lố so với chỉ tiêu đầu vào khống chế của đề bài:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                    {zoningResults1_2000.exceededDensity && (
                      <div className="bg-white border border-rose-200 text-rose-700 font-mono text-[10.5px] p-2 rounded-none flex items-center justify-between">
                        <span>● Lố mật độ xây dựng:</span>
                        <strong className="text-rose-900 bg-rose-50 px-1.5 py-0.5 rounded-none">{zoningResults1_2000.actualCoverageDensity.toFixed(1)}% &gt; {maxDensityLimit}%</strong>
                      </div>
                    )}
                    {zoningResults1_2000.exceededHeight && (
                      <div className="bg-white border border-rose-200 text-rose-700 font-mono text-[10.5px] p-2 rounded-none flex items-center justify-between">
                        <span>● Vượt tầng cao tối đa:</span>
                        <strong className="text-rose-900 bg-rose-50 px-1.5 py-0.5 rounded-none">&gt; {maxFloorsLimit} Tầng</strong>
                      </div>
                    )}
                    {zoningResults1_2000.exceededFAR && (
                      <div className="bg-white border border-rose-200 text-rose-700 font-mono text-[10.5px] p-2 rounded-none flex items-center justify-between">
                        <span>● Vượt hệ số sử dụng (FAR):</span>
                        <strong className="text-rose-900 bg-rose-50 px-1.5 py-0.5 rounded-none">{zoningResults1_2000.actualFAR.toFixed(2)} &gt; {maxFARLimit1_2000}</strong>
                      </div>
                    )}
                    {zoningResults1_2000.landTooSmall && (
                      <div className="bg-white border border-rose-200 text-rose-700 font-mono text-[10.5px] p-2 rounded-none flex items-center justify-between">
                        <span>● Đất quá bé (Footprint tháp trùm bọc đất):</span>
                        <strong className="text-rose-900 bg-rose-50 px-1.5 py-0.5 rounded-none font-bold">Tháp &gt; Lô đất</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* GRAPHICS ARCHITECTURAL SCHEMATIC (Requirement 6 - Minimalist styled) */}
              <div className="bg-slate-900 p-5 rounded-none border border-slate-850 flex flex-col relative select-none overflow-hidden hover:shadow-none transition-all">
                
                <div className="absolute top-3 left-3 flex gap-1 text-[9px] uppercase font-bold text-slate-450 font-mono">
                  <Layers className="w-3.5 h-3.5 text-[#339af0]" />
                  <span>PHỐI CẢNH QUY HOẠCH PHÂN KHU THÁP (TMDV & Ở)</span>
                </div>

                <div className="absolute top-3 right-3 text-[9px] font-bold text-teal-400 font-mono">
                  Diện tích khối: {(towerLength * towerWidth).toLocaleString()} m² tháp
                </div>

                {/* Render dynamic allocated towers side-by-side with priorities grouped (Requirement 4) */}
                <div className="flex justify-center items-end gap-6 mt-10 min-h-[14rem] pb-2 relative z-10">
                  {zoningResults1_2000.towers.map((tower, idx) => {
                    const isExceeded = tower.totalFloors > maxFloorsLimit;
                    return (
                      <div key={tower.id} className="flex flex-col items-center justify-end h-full w-20 shrink-0">
                        
                        {/* Display Tower Details */}
                        <div className="text-[9.5px] text-slate-300 font-bold mb-1.5 leading-tight font-mono text-center">
                          {tower.name}
                          <span className="block text-[8px] text-slate-400 font-medium">({tower.totalFloors} Tầng)</span>
                        </div>

                        {/* Interactive Tower Geometry Stack */}
                        <div 
                          className={`w-full flex flex-col justify-end relative shadow-lg transition-all rounded-xs border-2 ${isExceeded ? 'border-rose-500 bg-rose-950/20 shadow-rose-900/30' : 'border-slate-700 bg-slate-800'}`}
                          style={{ height: `${Math.min(180, Math.max(35, tower.totalFloors * 5))}px` }}
                        >
                          {/* Inner layer segmentation representation (Commercial vs Residential stacked) */}
                          <div className="flex flex-col h-full w-full justify-end">
                            
                            {/* Residential Floors Stack (Blue) */}
                            {tower.resiFloors > 0 && (
                              <div 
                                className="bg-sky-500/80 border-b border-sky-400/30 flex items-center justify-center relative transition-all"
                                style={{ height: `${(tower.resiFloors / tower.totalFloors) * 100}%` }}
                                title={`${tower.name}: ${tower.resiFloors} tầng căn hộ ở`}
                              >
                                <span className="font-mono text-[9px] font-black text-white drop-shadow">Ở:{tower.resiFloors}T</span>
                                
                                {/* Stripes */}
                                <div className="absolute inset-0 flex flex-col justify-between opacity-20 pointer-events-none">
                                  {Array.from({ length: Math.min(8, tower.resiFloors) }).map((_, sIdx) => (
                                    <div key={sIdx} className="h-px bg-white w-full"></div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Commercial Floors Stack (Indigo) */}
                            {tower.commFloors > 0 && (
                              <div 
                                className="bg-indigo-600/85 border-b border-indigo-500/30 flex items-center justify-center relative transition-all"
                                style={{ height: `${(tower.commFloors / tower.totalFloors) * 100}%` }}
                                title={`${tower.name}: ${tower.commFloors} tầng Thương mại - Văn phòng`}
                              >
                                <span className="font-mono text-[9px] font-black text-white drop-shadow">TM:{tower.commFloors}T</span>
                                
                                {/* Stripes */}
                                <div className="absolute inset-0 flex flex-col justify-between opacity-20 pointer-events-none">
                                  {Array.from({ length: Math.min(8, tower.commFloors) }).map((_, sIdx) => (
                                    <div key={sIdx} className="h-px bg-white w-full"></div>
                                  ))}
                                </div>
                              </div>
                            )}

                          </div>

                          {/* Highlight individual tower if exceeded maximum height */}
                          {isExceeded && (
                            <div className="absolute -inset-1 border-2 border-red-600 animate-pulse pointer-events-none text-red-500 font-mono text-[8px] font-bold text-center bg-red-950/20 flex flex-col justify-center">
                              ⚠️ VƯỢT CAO
                            </div>
                          )}
                        </div>

                        {/* Usage category summary indicator */}
                        <div className="mt-2 w-full text-center">
                          <span className={`text-[8.5px] font-bold py-0.5 px-1 inline-block leading-none border ${
                            tower.resiFloors > 0 && tower.commFloors > 0
                              ? 'bg-purple-950/30 text-purple-300 border-purple-800'
                              : tower.resiFloors > 0
                                ? 'bg-sky-950/30 text-sky-300 border-sky-800'
                                : 'bg-indigo-950/30 text-indigo-300 border-indigo-800'
                          }`}>
                            {tower.resiFloors > 0 && tower.commFloors > 0 ? 'HỖN HỢP' : tower.resiFloors > 0 ? 'CĂN HỘ Ở' : 'TMDV'}
                          </span>
                        </div>

                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 text-[9.5px] text-slate-400 font-mono border-t border-slate-800 pt-2 flex flex-col sm:flex-row justify-between gap-1">
                  <span>● Tổng chiều cao thiết kế trung bình: ~{Math.round(zoningResults1_2000.totalRequiredFloors / zoningResults1_2000.calculatedNumTowers) * 3.2}m</span>
                  <span>● Tổng số tầng thiết kế: {zoningResults1_2000.totalRequiredFloors} tầng (Phân bổ {zoningResults1_2000.resiFloorsRequired} tầng Ở cơ hữu & {zoningResults1_2000.commFloorsRequired} tầng TMDV)</span>
                </div>
              </div>

              {/* INTERACTIVE MANUAL TOWER ADJUSTMENT BOARD */}
              <div className="bg-[#f8f9fa] p-4 border border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-300 pb-2 mb-3 gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase">
                    <Sliders className="w-3.5 h-3.5 text-[#0056b3]" />
                    <span>Tùy chỉnh tăng/giảm số tầng cơ hữu tháp</span>
                  </div>
                  {Object.keys(towerFloorOverrides).length > 0 && (
                    <button
                      onClick={() => setTowerFloorOverrides({})}
                      className="text-[9px] font-mono bg-rose-600 hover:bg-rose-700 text-white font-bold px-2 py-1 uppercase border border-rose-600 transition-all cursor-pointer"
                    >
                      Xóa Tùy Chỉnh (Reset về máy tự tính)
                    </button>
                  )}
                </div>

                <p className="text-[10.5px] text-slate-600 mb-3 leading-relaxed">
                  Thiết lập tăng/giảm độc lập tầng <strong>Ở</strong> và diện tích <strong>Thương mại</strong>. 
                  Hệ thống cốt lõi sẽ cập nhật tổng GFA thực tế, số căn hộ, dân số và số đỗ xe QCVN tức thì để đánh giá độ vượt ranh giới tối đa.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {zoningResults1_2000.towers.map((tower) => (
                    <div key={tower.id} className={`p-3 bg-white border ${tower.hasOverride ? 'border-amber-400 bg-amber-50/10' : 'border-slate-205'} flex flex-col gap-2`}>
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                        <span className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          ● {tower.name}
                          {tower.hasOverride && <span className="text-[7.5px] bg-amber-500 text-white font-normal px-1 py-0.2">TÙY BIẾN</span>}
                        </span>
                        <span className={`text-[10px] font-mono font-extrabold ${tower.totalFloors > maxFloorsLimit ? 'text-rose-600' : 'text-slate-600'}`}>
                          {tower.totalFloors}T / {maxFloorsLimit}T
                        </span>
                      </div>

                      <div className="flex flex-col gap-1.5 text-[10.5px]">
                        {/* Residential tuning */}
                        <div className="flex items-center justify-between bg-slate-50 p-1 border border-slate-100">
                          <span className="text-[8.5px] uppercase font-bold text-slate-500 font-sans">Căn hộ ở</span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                const current = towerFloorOverrides[tower.id] || { resiFloors: tower.resiFloors, commFloors: tower.commFloors };
                                setTowerFloorOverrides(prev => ({
                                  ...prev,
                                  [tower.id]: {
                                    ...current,
                                    resiFloors: Math.max(0, current.resiFloors - 1)
                                  }
                                }));
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-sky-700 w-4 text-center">{tower.resiFloors}</span>
                            <button
                              onClick={() => {
                                const current = towerFloorOverrides[tower.id] || { resiFloors: tower.resiFloors, commFloors: tower.commFloors };
                                setTowerFloorOverrides(prev => ({
                                  ...prev,
                                  [tower.id]: {
                                    ...current,
                                    resiFloors: current.resiFloors + 1
                                  }
                                }));
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Commercial tuning */}
                        <div className="flex items-center justify-between bg-slate-50 p-1 border border-slate-100">
                          <span className="text-[8.5px] uppercase font-bold text-slate-500 font-sans">Thương mại</span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                const current = towerFloorOverrides[tower.id] || { resiFloors: tower.resiFloors, commFloors: tower.commFloors };
                                setTowerFloorOverrides(prev => ({
                                  ...prev,
                                  [tower.id]: {
                                    ...current,
                                    commFloors: Math.max(0, current.commFloors - 1)
                                  }
                                }));
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-indigo-700 w-4 text-center">{tower.commFloors}</span>
                            <button
                              onClick={() => {
                                const current = towerFloorOverrides[tower.id] || { resiFloors: tower.resiFloors, commFloors: tower.commFloors };
                                setTowerFloorOverrides(prev => ({
                                  ...prev,
                                  [tower.id]: {
                                    ...current,
                                    commFloors: current.commFloors + 1
                                  }
                                }));
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* REPORT METRICS BOARD */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-700">
                
                {/* METRIC CARD 1 */}
                <div className="border border-slate-205 p-4 rounded-lg flex flex-col gap-3 bg-[#f8f9fa]/50">
                  <h5 className="font-bold border-b border-slate-200 pb-1 px-1 text-slate-800 uppercase tracking-wide text-[10px] flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5 text-blue-600" />
                    A. Các chỉ tiêu quy hoạch tối đa của lô đất (Chỉ tiêu khống chế đầu vào)
                  </h5>

                  <table className="w-full text-left border-collapse">
                    <tbody>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Chỉ tiêu tổng GFA tối đa:</td>
                        <td className="py-1.5 text-right font-mono font-bold text-slate-900">{Math.round(zoningResults1_2000.allowedTotalGFA).toLocaleString()} m²</td>
                      </tr>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Chỉ tiêu GFA TMDV tối đa (FAR {maxCommFAR}):</td>
                        <td className="py-1.5 text-right font-mono font-bold text-indigo-700">{Math.round(zoningResults1_2000.allowedCommGFA).toLocaleString()} m²</td>
                      </tr>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Chỉ tiêu GFA Căn hộ Ở tối đa (FAR {zoningResults1_2000.allowedResiFAR.toFixed(2)}):</td>
                        <td className="py-1.5 text-right font-mono font-bold text-cyan-700">{Math.round(zoningResults1_2000.allowedResiGFA).toLocaleString()} m²</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 text-slate-500 font-medium">Giới hạn dân cư:</td>
                        <td className="py-1.5 text-right font-mono font-bold text-emerald-700">{maxPopulation1_2000.toLocaleString()} người</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* METRIC CARD 2 */}
                <div className="border border-slate-205 p-4 rounded-lg flex flex-col gap-3 bg-[#f8f9fa]/50">
                  <h5 className="font-bold border-b border-slate-200 pb-1 px-1 text-slate-800 uppercase tracking-wide text-[10px] flex items-center gap-1">
                    <Sliders className="w-3.5 h-3.5 text-[#0056b3]" />
                    B. Nghiệm thu thiết kế phân bổ hình học tháp thực tế
                  </h5>

                  <table className="w-full text-left border-collapse">
                    <tbody>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Mật độ xây dựng chân đế tháp:</td>
                        <td className={`py-1.5 text-right font-mono font-bold ${zoningResults1_2000.exceededDensity ? 'text-red-600 bg-red-50 px-1 rounded' : 'text-slate-900'}`}>
                          {zoningResults1_2000.actualCoverageDensity.toFixed(1)}% {zoningResults1_2000.exceededDensity && '⚠️'} (Max {maxDensityLimit}%)
                        </td>
                      </tr>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Mức độ khai thác Hệ số FAR thực tế:</td>
                        <td className={`py-1.5 text-right font-mono font-bold ${zoningResults1_2000.exceededFAR ? 'text-red-600' : 'text-slate-900'}`}>
                          {zoningResults1_2000.actualFAR.toFixed(2)} lần (Max {maxFARLimit1_2000})
                        </td>
                      </tr>
                      <tr className="border-b border-dashed border-slate-200/80">
                        <td className="py-1.5 text-slate-500 font-medium">Tổng diện tích GFA tháp thiết kế:</td>
                        <td className="py-1.5 text-right font-mono font-bold text-slate-900">{Math.round(zoningResults1_2000.actualDesignedTotalGFA).toLocaleString()} m²</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 text-slate-500 font-medium">Ước tính số Căn hộ đạt được:</td>
                        <td className="py-1.5 text-right font-mono font-bold text-emerald-600">
                          {zoningResults1_2000.computedMaxApartments} căn 
                          {zoningResults1_2000.isLimitedByPop && <span className="text-[8.5px] text-slate-450 block font-normal">(Capped by Population)</span>}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>

              {/* SOCIAL INFRASTRUCTURE & PARKING REVENUE */}
              <div className="p-4 bg-indigo-50/45 rounded-none border border-indigo-100 flex flex-col gap-3">
                <span className="text-[10px] uppercase font-mono font-bold text-indigo-950 block">C. Đánh giá bãi đỗ xe chi tiết & hạ tầng cơ hữu bắt buộc (QCVN 04:2021 & QCVN 01:2021)</span>
                
                <p className="text-[10.5px] text-slate-650 leading-relaxed">
                  Phương án phân bổ tháp tạo ra tổng quy mô dân số dự kiến <strong>{(zoningResults1_2000.computedMaxApartments * 3.5).toLocaleString()} người</strong> (ở quy mô trung bình 3.5 người/căn hộ). 
                  Nhằm tuân thủ các quy định hiện hành về đỗ xe và hạ tầng xã hội liên kết, bối cảnh tính toán chi tiết bãi đỗ xe được tổng hợp như sau:
                </p>

                {/* Granular Parking breakdown requested by user */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[10.5px] bg-white p-3 border border-indigo-100 font-mono">
                  
                  {/* Part 1: Residential Parking detailed math */}
                  <div className="flex flex-col gap-2">
                    <span className="font-bold text-sky-850 text-[10px] uppercase font-sans border-b border-sky-100 pb-1 flex justify-between">
                      <span>1. Đỗ Xe Căn Hộ Ở (QCVN 04:2021)</span>
                      <span>Min 20m² / 100m² NSA</span>
                    </span>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Diện tích thương phẩm (NSA):</span>
                      <span className="text-slate-900 font-bold">{Math.round(zoningResults1_2000.requiredResiNSA).toLocaleString()} m²</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tổng diện tích đỗ xe yêu cầu:</span>
                      <span className="text-sky-700 font-bold">{Math.round(zoningResults1_2000.requiredResiParkingArea).toLocaleString()} m²</span>
                    </div>
                    <div className="flex justify-between bg-sky-50/40 p-1 font-sans text-[9.5px]">
                      <span className="text-sky-900 font-medium">● Ước lượng Ô tô (60% diện tích, 25m²/xe):</span>
                      <span className="text-sky-900 font-extrabold font-mono">{zoningResults1_2000.resiCarParkingSlots} chỗ</span>
                    </div>
                    <div className="flex justify-between bg-sky-50/40 p-1 font-sans text-[9.5px]">
                      <span className="text-sky-900 font-medium">● Ước lượng Xe máy (40% diện tích, 3m²/xe):</span>
                      <span className="text-sky-900 font-extrabold font-mono">{zoningResults1_2000.resiMotorbikeSlots} chỗ</span>
                    </div>
                  </div>

                  {/* Part 2: Commercial Parking detailed math */}
                  <div className="flex flex-col gap-2">
                    <span className="font-bold text-indigo-850 text-[10px] uppercase font-sans border-b border-indigo-100 pb-1 flex justify-between">
                      <span>2. Đỗ Xe Thương Mại (QCVN 01:2021)</span>
                      <span>Min 15m² / 100m² GFA</span>
                    </span>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tổng diện tích GFA TMDV:</span>
                      <span className="text-slate-900 font-bold">{Math.round(zoningResults1_2000.finalCommGFA).toLocaleString()} m²</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tổng diện tích đỗ xe yêu cầu:</span>
                      <span className="text-indigo-700 font-bold">{Math.round(zoningResults1_2000.requiredCommParkingArea).toLocaleString()} m²</span>
                    </div>
                    <div className="flex justify-between bg-indigo-50/40 p-1 font-sans text-[9.5px]">
                      <span className="text-indigo-900 font-medium">● Ước lượng Ô tô (70% diện tích, 25m²/xe):</span>
                      <span className="text-indigo-900 font-extrabold font-mono">{zoningResults1_2000.commCarParkingSlots} chỗ</span>
                    </div>
                    <div className="flex justify-between bg-indigo-50/40 p-1 font-sans text-[9.5px]">
                      <span className="text-indigo-900 font-medium">● Ước lượng Xe máy (30% diện tích, 3m²/xe):</span>
                      <span className="text-indigo-900 font-extrabold font-mono">{zoningResults1_2000.commMotorbikeSlots} chỗ</span>
                    </div>
                  </div>

                </div>

                {/* Part 3: Basements assessment summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[10.5px] font-mono mt-1 text-slate-800">
                  <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                    <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Yêu cầu chung bãi đỗ xe:</span>
                    <div className="text-slate-950 font-bold flex flex-col gap-0.5">
                      <span>{Math.round(zoningResults1_2000.totalParkingAreaNeeded).toLocaleString()} m²</span>
                      <span className="text-[9px] text-[#0056b3] font-normal">({zoningResults1_2000.totalCalculatedCarSlots} Ô tô / {zoningResults1_2000.totalCalculatedMotorbikeSlots} Xe máy)</span>
                    </div>
                    <span className="text-[8px] text-slate-400 block font-sans mt-1">Hầm khả dụng: ~{Math.round(zoningResults1_2000.maxBasementLimitOnLand).toLocaleString()} m²/tầng</span>
                  </div>
                  
                  <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                    <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Tầng hầm đỗ xe cần đạt:</span>
                    <strong className="text-slate-950 font-bold text-xs block">{zoningResults1_2000.basementFloorsNeeded.toFixed(2)} Tầng hầm</strong>
                    <span className="text-[8px] text-emerald-700 block font-normal font-sans mt-0.5">✔️ Đề xuất: Thi công {Math.ceil(zoningResults1_2000.basementFloorsNeeded)} hầm</span>
                  </div>

                  <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                    <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Đất xanh liên kết:</span>
                    <strong className="text-emerald-700 font-bold block">~{Math.round(zoningResults1_2000.computedMaxApartments * 3.5 * 2.0).toLocaleString()} m²</strong>
                    <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mt-1">Đất giáo dục:</span>
                    <strong className="text-[#0056b3] font-bold block">~{Math.round(zoningResults1_2000.computedMaxApartments * 3.5 * 2.7).toLocaleString()} m²</strong>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* RENDER VIEW FOR TAB 2: ORIGINAL TARGET APARTMENTS */}
          {activeTab === 'target_apartments' && (
            <>
              {/* 2. RESULT GRID / SCENARIOS PANEL */}
              <div className="bg-[#f8f9fa] p-5 rounded-xl border border-slate-200 flex flex-col gap-4 shadow-sm">
                
                {/* Controls menu */}
                <div className="bg-white p-4 border border-[#dee2e6] flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[11px] text-[#1a1a1a] font-extrabold uppercase tracking-wider">
                      {isSolving ? 'ĐANG TÍNH TOÁN KỊCH BẢN PHÙ HỢP...' : `DANH SÁCH PHƯƠNG ÁN PHÙ HỢP (${scenarios.length} KỊCH BẢN KHẢ THI)`}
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

                {/* List of scenarios scrollable frame */}
                <div className="max-h-[350px] overflow-y-auto pr-1.5 custom-scrollbar border border-[#dee2e6] bg-slate-50 p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {scenarios.map((sc) => {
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
                              <strong className="text-[#1a1a1a] font-mono text-xs">{sc.recommendedBasementFloors} tầng</strong>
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

              {/* 3. DETAILED COMPREHENSIVE RESULTS FOR TAB 2 */}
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
                        <span>MÔ HÌNH HÓA THÔ TRỰC QUAN</span>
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
                                  <span className="font-mono text-[9px] font-bold text-white select-none font-sans">Đế:{activeScenario.podiumFloors}T</span>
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
                            {(Math.round(activeScenario.residentialGFA / activeScenario.blocks)).toLocaleString()} m²/sàn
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
                      <h5 className="font-bold border-b border-[#dee2e6] pb-1.5 uppercase text-[#1a1a1a] text-[10px] tracking-wider font-sans pt-2 flex justify-between items-center">
                        <span>B. Cấu hình đỗ xe chi tiết & hạ tầng giao thông tĩnh ({locality === 'tphcm' ? 'HCMC' : locality === 'dong_nai' ? 'Đồng Nai' : 'QCVN'})</span>
                        <span className="text-[9px] text-[#0056b3] font-mono lowercase">(tính theo NSA & cơ chế phân bổ vùng)</span>
                      </h5>
                      
                      <div className="p-4 bg-indigo-50/40 rounded-none border border-indigo-100 flex flex-col gap-3 font-sans">
                        <p className="text-[10.5px] text-slate-650 leading-relaxed font-sans">
                          Để đạt được chỉ tiêu cấp phép và phê duyệt dự án, bãi đỗ xe được tối ưu hóa tự động theo quyết định quy hoạch của địa phương: 
                          <strong className="text-slate-900 font-bold ml-1">
                            {locality === 'tphcm' ? 'TP. Hồ Chí Minh (QĐ 32/2025/QĐ-UBND)' : locality === 'dong_nai' ? 'Đồng Nai (QĐ 09/2025/QĐ-UBND)' : 'QCVN 04:2021/BXD'}
                          </strong>.
                        </p>

                        {/* Granular Parking breakdown for Active Scenario */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[10.5px] bg-white p-3 border border-indigo-100 font-mono">
                          
                          {/* Part 1: Residential Parking detailed math */}
                          <div className="flex flex-col gap-1.5">
                            <span className="font-bold text-sky-850 text-[10px] uppercase font-sans border-b border-sky-100 pb-1 flex justify-between">
                              <span>1. Đỗ Xe Căn Hộ Ở ({locality === 'tphcm' ? '25m²/100m²' : locality === 'dong_nai' ? '18m²/100m²' : '20m²/100m²'})</span>
                              <span className="text-sky-700 bg-sky-50 px-1 text-[8.5px]">NSA</span>
                            </span>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Diện tích thương phẩm (NSA):</span>
                              <span className="text-slate-900 font-bold">{Math.round(activeScenario.residentialNSA).toLocaleString()} m²</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Tổng diện tích đỗ xe yêu cầu:</span>
                              <span className="text-sky-700 font-bold">{Math.round(activeScenario.requiredResiParkingArea).toLocaleString()} m²</span>
                            </div>
                            <div className="flex justify-between bg-sky-50/45 p-1 font-sans text-[9.5px]">
                              <span className="text-sky-900 font-medium">● Ước lượng Ô tô (25m²/xe):</span>
                              <span className="text-sky-900 font-extrabold font-mono">{activeScenario.resiCarParkingSlots} chỗ</span>
                            </div>
                            <div className="flex justify-between bg-sky-50/45 p-1 font-sans text-[9.5px]">
                              <span className="text-sky-900 font-medium">● Ước lượng Xe máy (3m²/xe):</span>
                              <span className="text-sky-900 font-extrabold font-mono">{activeScenario.resiMotorbikeSlots} chỗ</span>
                            </div>
                          </div>

                          {/* Part 2: Commercial Parking detailed math */}
                          <div className="flex flex-col gap-1.5">
                            <span className="font-bold text-indigo-850 text-[10px] uppercase font-sans border-b border-indigo-100 pb-1 flex justify-between">
                              <span>2. Đỗ Xe Khối Đế TM ({locality === 'tphcm' ? '20m²/100m²' : locality === 'dong_nai' ? '12m²/100m²' : '15m²/100m²'})</span>
                              <span className="text-indigo-700 bg-indigo-50 px-1 text-[8.5px]">GFA</span>
                            </span>
                            <div className="flex justify-between">
                              <span className="text-slate-500">GFA thương mại hỗ trợ:</span>
                              <span className="text-slate-900 font-bold">{Math.round(activeScenario.podiumGFA).toLocaleString()} m²</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Tổng diện tích đỗ xe yêu cầu:</span>
                              <span className="text-indigo-700 font-bold">{Math.round(activeScenario.requiredCommParkingArea).toLocaleString()} m²</span>
                            </div>
                            <div className="flex justify-between bg-indigo-50/45 p-1 font-sans text-[9.5px]">
                              <span className="text-indigo-900 font-medium">● Ước lượng Ô tô (25m²/xe):</span>
                              <span className="text-indigo-900 font-extrabold font-mono">{activeScenario.commCarParkingSlots} chỗ</span>
                            </div>
                            <div className="flex justify-between bg-indigo-50/45 p-1 font-sans text-[9.5px]">
                              <span className="text-indigo-900 font-medium">● Ước lượng Xe máy (3m²/xe):</span>
                              <span className="text-indigo-900 font-extrabold font-mono">{activeScenario.commMotorbikeSlots} chỗ</span>
                            </div>
                          </div>

                        </div>

                        {/* Part 3: Basements assessment summary */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[10.5px] font-mono mt-1 text-slate-800">
                          <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                            <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Yêu cầu chung bãi đỗ:</span>
                            <div className="text-slate-950 font-bold flex flex-col gap-0.5">
                              <span>{Math.round(activeScenario.totalParkingAreaNeeded).toLocaleString()} m²</span>
                              <span className="text-[9px] text-[#0056b3] font-normal">({activeScenario.totalCalculatedCarSlots} Ô tô / {activeScenario.totalCalculatedMotorbikeSlots} Xe máy)</span>
                            </div>
                            <span className="text-[8px] text-slate-400 block font-sans mt-1">Khả năng hầm: ~{Math.round(landArea * (basementDensity / 100)).toLocaleString()} m²/tầng</span>
                          </div>
                          
                          <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                            <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Diện tích hầm thực tế cần đạt:</span>
                            <strong className="text-slate-950 font-bold text-xs block">{(activeScenario.totalParkingAreaNeeded * 1.3).toLocaleString()} m²</strong>
                            <span className="text-[8.5px] text-indigo-700 block mt-1 font-sans font-medium">Nhân hệ số lưu thông 1.3</span>
                          </div>

                          <div className="bg-white border border-indigo-150 p-2.5 rounded-none shadow-none">
                            <span className="block text-[8px] text-slate-450 uppercase font-sans font-bold mb-0.5">Đề xuất tối ưu số tầng hầm:</span>
                            <strong className="text-emerald-700 font-extrabold block text-sm">{activeScenario.requiredBasementFloors.toFixed(2)} hầm</strong>
                            <span className="text-[8.5px] text-emerald-800 block font-semibold font-sans mt-1">✔️ Khuyên dùng: {Math.ceil(activeScenario.requiredBasementFloors)} tầng hầm</span>
                          </div>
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
            </>
          )}

        </div>

      </div>

    </div>
  );
}
