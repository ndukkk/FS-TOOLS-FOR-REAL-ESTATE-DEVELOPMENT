/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ProjectType = 'chung_cu' | 'hon_hop';

export type LocalityType = 'qcvn' | 'tphcm' | 'dong_nai';

export interface BedroomRatio {
  bedrooms: 1 | 2 | 3 | 4;
  ratio: number; // percentage (e.g. 30)
  avgArea: number; // m2
  isSocialOrResettlement?: boolean; // Specific to HCMC social housing criteria
}

export interface FSInput {
  projectName: string;
  landArea: number; // m2
  projectType: ProjectType;
  locality: LocalityType;
  
  // Podium (Khối đế)
  podiumFloors: number;
  podiumFloorHeight: number; // m
  podiumDensityProposed: number; // %
  
  // Tower (Khối tháp)
  towerFloors: number;
  towerFloorHeight: number; // m
  towerDensityProposed: number; // %
  
  // Product & Efficiency
  efficiencyRate: number; // % (default 78)
  avgApartmentArea: number; // m2 (default 70)
  useDetailedMix: boolean;
  bedroomMix: BedroomRatio[];
  
  // Education & Regional settings
  eduZone?: 'urban' | 'compressed' | 'rural';
  
  // Basement (Tầng hầm)
  basementDensity: number; // % (default 90)
  customDensityLimit?: number; // % Optional custom cap override
  maxPopulationCap?: number; // people (Optional Subdivision cap override)

  // Fire Safety settings
  pcccHasSprinklers?: boolean; // default true
  pcccCorridorType?: 'middle_double' | 'single_side'; // default 'middle_double'
  pcccBldgWidth?: number; // default 20

  // Timestamp for saved projects tracking
  updatedAt?: number;

  // Custom typical floor ratio scaling setup for each individual floor
  useCustomFloorRatios?: boolean;
  customFloorRatios?: number[]; // footprint percentage (%) for each floor from floor 1 to totalFloors

  // Tower Commercial / Residential Split & Dynamic Population Optimization
  towerCommercialFloors?: number;
  autoOptimizeGFAForPopulationCap?: boolean;
}

export interface FSResult {
  interpolatedMaxDensity: number; // %
  maxPodiumDensityLimit: number; // %
  proposedTotalDensity: number; // %
  
  podiumGFA: number; // m2
  towerGFA: number; // m2
  totalGFA: number; // m2
  
  residentialGFA: number; // m2
  commercialGFA: number; // m2

  towerCommercialGFA?: number; // m2
  towerResidentialGFA?: number; // m2
  towerCommercialFloorsActual?: number; // number of commercial floors in tower
  towerResidentialFloorsActual?: number; // number of residential floors in tower
  autoOptimizeApplied?: boolean; // highlight optimization applied state
  
  residentialNSA: number; // m2
  commercialNSA: number; // m2
  totalNSA: number; // m2
  
  totalApartments: number;
  totalPopulation: number;
  populationMethodDesc: string;
  
  // Parking requirements
  requiredCarSpots: number;
  requiredCarArea: number; // m2
  requiredMotorbikeSpots: number;
  requiredMotorbikeArea: number; // m2
  totalParkingAreaPaper: number; // m2
  totalParkingAreaBasement: number; // m2 (including 1.5 multiplier)
  
  // Basement requirements
  maxBasementFootprint: number; // m2
  requiredBasementFloors: number;
  recommendedBasementFloors: number;
  requiredEduLand: number; // m2 educational land required
  requiredPreschoolLand: number;
  requiredPrimaryLand: number;
  requiredSecondaryLand: number;
  requiredHighSchoolLand: number;
  numPreschoolChildren: number;
  numPrimaryStudents: number;
  numSecondaryStudents: number;
  numHighSchoolStudents: number;
  requiredGovLand: number; // m2 healthcare/medical land required
  requiredGreenLand: number; // m2 public green space required
  requiredCulturalLand: number; // m2 public cultural/sport space required
  
  // Fire Safety (QCVN 06:2022/2023)
  pcccHeight: number;
  typicalFloorArea: number;
  pcccHasSprinklers: boolean;
  pcccCorridorType: 'middle_double' | 'single_side';
  bldgWidthAssumed: number;
  estBldgLength: number;
  singleStairAllowed: boolean;
  singleStairIssues: string[];
  minEscapeStairs: number;
  stairsByCodeLimit: number;
  stairsByDistanceLimit: number;
  stairsByCompartmentLimit: number;
  maxDeadEndDistance: number;
  maxBetweenDistance: number;
  pcccExplanation: string;
  
  // Step-by-step audit details
  interpolationSteps: {
    height: number;
    nearestHeights: number[];
    nearestAreas: number[];
    matrixValues: number[][];
    calculationText: string;
  };
}

export interface ProjectTemplate {
  name: string;
  description: string;
  input: FSInput;
}
