/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProjectTemplate } from '../types';

export const TEMPLATES: ProjectTemplate[] = [
  {
    name: "Golden Slate - Quận 2, TP.HCM (Thương mại)",
    description: "Chung cư cao cấp quy mô 7,500m², thiết kế khối đế trung tâm thương mại và tháp căn hộ sang trọng. Sử dụng chỉ tiêu dân số chi tiết theo phòng năm 2025 tại TP.HCM.",
    input: {
      projectName: "Dự án Chung cư Golden Slate",
      landArea: 7500,
      projectType: "chung_cu",
      locality: "tphcm",
      podiumFloors: 3,
      podiumFloorHeight: 4.5,
      podiumDensityProposed: 50,
      towerFloors: 22,
      towerFloorHeight: 3.3,
      towerDensityProposed: 38,
      efficiencyRate: 78,
      avgApartmentArea: 72,
      useDetailedMix: true,
      bedroomMix: [
        { bedrooms: 1, ratio: 30, avgArea: 48 },
        { bedrooms: 2, ratio: 50, avgArea: 72 },
        { bedrooms: 3, ratio: 20, avgArea: 105 }
      ],
      basementDensity: 95,
      maxPopulationCap: 1600
    }
  },
  {
    name: "Riverside Center - Biên Hòa, Đồng Nai",
    description: "Tổ hợp chung cư & thương mại dịch vụ 1.2 ha tại TP. Biên Hòa. Sử dụng chỉ tiêu dân số riêng theo số lượng phòng ở và diện tích sàn của tỉnh Đồng Nai mới nhất.",
    input: {
      projectName: "Riverside Center Biên Hòa",
      landArea: 12000,
      projectType: "hon_hop",
      locality: "dong_nai",
      podiumFloors: 4,
      podiumFloorHeight: 4.2,
      podiumDensityProposed: 55,
      towerFloors: 18,
      towerFloorHeight: 3.2,
      towerDensityProposed: 40,
      efficiencyRate: 78,
      avgApartmentArea: 68,
      useDetailedMix: true,
      bedroomMix: [
        { bedrooms: 1, ratio: 20, avgArea: 42 },
        { bedrooms: 2, ratio: 60, avgArea: 65 },
        { bedrooms: 3, ratio: 20, avgArea: 98 }
      ],
      basementDensity: 90,
      maxPopulationCap: 2500
    }
  },
  {
    name: "Nhà ở xã hội Đất Lành - TP.HCM",
    description: "Chung cư NOXH quy mô trung bình 5,200m². Áp dụng cách định mức cơ cấu dân số của TP.HCM cho nhóm NOXH / tái định cư (diện tích căn nhỏ gọn, hệ số tối ưu).",
    input: {
      projectName: "Chung cư NOXH Đất Lành (XH)",
      landArea: 5200,
      projectType: "chung_cu",
      locality: "tphcm",
      podiumFloors: 1,
      podiumFloorHeight: 4.5,
      podiumDensityProposed: 40,
      towerFloors: 14,
      towerFloorHeight: 3.2,
      towerDensityProposed: 35,
      efficiencyRate: 80,
      avgApartmentArea: 55,
      useDetailedMix: true,
      bedroomMix: [
        { bedrooms: 1, ratio: 40, avgArea: 38 },
        { bedrooms: 2, ratio: 60, avgArea: 58 }
      ],
      basementDensity: 95,
      maxPopulationCap: 1500
    }
  }
];
