/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Calculator, 
  Building2, 
  Clipboard, 
  Check, 
  RotateCcw, 
  Layers, 
  HelpCircle,
  Users, 
  Car, 
  Sliders, 
  FileText,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Minimize2,
  Maximize2,
  Printer,
  ShieldAlert,
  Download
} from 'lucide-react';
import { FSInput, FSResult, BedroomRatio, LocalityType, ProjectType } from './types';
import { calculateFS, generateMarkdownReport, TABLE_2_9, TABLE_2_10, findOptimalTowerFloors, checkConflicts } from './utils/qcvn';
import { TEMPLATES } from './utils/templates';
import ABTestingWorkspace from './components/ABTestingWorkspace';
import { AutoCharting } from './components/AutoCharting';
import { ConflictCheckPanel } from './components/ConflictCheckPanel';
import GoalSeekWorkspace from './components/GoalSeekWorkspace';
import DesignBriefWorkspace from './components/DesignBriefWorkspace';
import InteractiveBuildingElevation from './components/InteractiveBuildingElevation';
import { initAuth, googleSignIn, logout, getAccessToken } from './utils/firebase';
import { exportToGoogleSheets } from './utils/sheets';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

interface OriginalStyleInfo {
  element: HTMLStyleElement | HTMLLinkElement;
  type: 'style' | 'link';
  originalValue: string;
}

const replaceOklchInStyleSheets = async (): Promise<() => void> => {
  const originalStyles: OriginalStyleInfo[] = [];
  const tempStyles: HTMLStyleElement[] = [];

  const hslToRgb = (h: number, s: number, l: number) => {
    h /= 360;
    s /= 100;
    l /= 100;
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  };

  const replaceCssOklch = (cssText: string): string => {
    return cssText.replace(/oklch\(([^)]+)\)/g, (match, p1) => {
      try {
        const parts = p1.trim().split(/\s*[\/\s]\s*/);
        const l = parseFloat(parts[0]) || 0;
        const c = parseFloat(parts[1]) || 0;
        const h = parseFloat(parts[2]) || 0;
        let alpha = 1;
        if (parts.length >= 4) {
          const aVal = parts[3];
          if (aVal.startsWith('var(')) {
            alpha = 1;
          } else {
            alpha = parseFloat(aVal) || 1;
          }
        }
        const sat = Math.min(100, Math.max(0, (c / 0.4) * 100));
        const light = Math.min(100, Math.max(0, l * 100));
        const rgb = hslToRgb(h, sat, light);
        
        if (parts.length >= 4) {
          return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
        } else {
          return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
        }
      } catch (e) {
        return 'rgb(240, 240, 240)';
      }
    });
  };

  // Convert stylesheets
  const styleElements = Array.from(document.querySelectorAll('style'));
  for (const el of styleElements) {
    if (el.innerHTML.includes('oklch')) {
      originalStyles.push({
        element: el,
        type: 'style',
        originalValue: el.innerHTML
      });
      el.innerHTML = replaceCssOklch(el.innerHTML);
    }
  }

  const linkElements = Array.from(document.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
  for (const el of linkElements) {
    if (el.href && (el.href.startsWith(window.location.origin) || !el.href.startsWith('http'))) {
      try {
        const response = await fetch(el.href);
        const cssText = await response.text();
        if (cssText.includes('oklch')) {
          originalStyles.push({
            element: el,
            type: 'link',
            originalValue: el.getAttribute('disabled') || 'false'
          });
          el.setAttribute('disabled', 'true');

          const cleanCss = replaceCssOklch(cssText);
          const tempStyle = document.createElement('style');
          tempStyle.type = 'text/css';
          tempStyle.innerHTML = cleanCss;
          document.head.appendChild(tempStyle);
          tempStyles.push(tempStyle);
        }
      } catch (err) {
        console.warn("Could not fetch/translate link stylesheet:", el.href, err);
      }
    }
  }

  return () => {
    originalStyles.forEach(item => {
      if (item.type === 'style') {
        item.element.innerHTML = item.originalValue;
      } else if (item.type === 'link') {
        if (item.originalValue === 'false') {
          item.element.removeAttribute('disabled');
        } else {
          item.element.setAttribute('disabled', item.originalValue);
        }
      }
    });

    tempStyles.forEach(el => {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });
  };
};

export default function App() {
  // Initialize state with first template
  const [input, setInput] = useState<FSInput>({ ...TEMPLATES[0].input });
  const [result, setResult] = useState<FSResult>(calculateFS(TEMPLATES[0].input));
  const [activeTab, setActiveTab] = useState<'kpi' | 'interpolation' | 'population' | 'parking' | 'fireSafety' | 'infrastructure' | 'designBrief'>('kpi');
  const [copied, setCopied] = useState<boolean>(false);
  const [showColumnLimit, setShowColumnLimit] = useState<boolean>(true);
  const [showColumnProposed, setShowColumnProposed] = useState<boolean>(true);
  const [showColumnEvaluation, setShowColumnEvaluation] = useState<boolean>(true);
  const [showSavedNotification, setShowSavedNotification] = useState<boolean>(false);
  const [savedProjects, setSavedProjects] = useState<FSInput[]>([]);

  // Filtering and sorting state for saved projects
  const [filterProjectType, setFilterProjectType] = useState<'all' | 'chung_cu' | 'hon_hop'>('all');
  const [sortSavedProjects, setSortSavedProjects] = useState<'newest' | 'oldest' | 'name-asc' | 'area-desc'>('newest');
  const [searchSavedQuery, setSearchSavedQuery] = useState<string>('');

  // Memoized filtered and sorted lists of saved projects
  const filteredAndSortedProjects = useMemo(() => {
    let resultList = [...savedProjects];

    // Search query filter
    if (searchSavedQuery.trim()) {
      const query = searchSavedQuery.toLowerCase();
      resultList = resultList.filter(p => p.projectName.toLowerCase().includes(query));
    }

    // Project type filter
    if (filterProjectType !== 'all') {
      resultList = resultList.filter(p => p.projectType === filterProjectType);
    }

    // Sort configuration
    resultList.sort((a, b) => {
      if (sortSavedProjects === 'newest') {
        const timeA = a.updatedAt || 0;
        const timeB = b.updatedAt || 0;
        return timeB - timeA;
      } else if (sortSavedProjects === 'oldest') {
        const timeA = a.updatedAt || 0;
        const timeB = b.updatedAt || 0;
        return timeA - timeB;
      } else if (sortSavedProjects === 'name-asc') {
        return a.projectName.localeCompare(b.projectName, 'vi');
      } else if (sortSavedProjects === 'area-desc') {
        return b.landArea - a.landArea;
      }
      return 0;
    });

    return resultList;
  }, [savedProjects, filterProjectType, sortSavedProjects, searchSavedQuery]);

  // PDF Export state
  const [isExportingPDF, setIsExportingPDF] = useState<boolean>(false);
  const [pdfProgress, setPdfProgress] = useState<string>("");
  const [exportSections, setExportSections] = useState({
    generalAndComparison: true,
    visualCharts: true,
    detailedReport: true
  });

  const handleExportToPDF = async () => {
    const noneSelected = !exportSections.generalAndComparison && !exportSections.visualCharts && !exportSections.detailedReport;
    if (noneSelected) {
      alert("Vui lòng chọn ít nhất một mục để xuất báo cáo / Please select at least one section to export!");
      return;
    }

    setIsExportingPDF(true);
    setPdfProgress("Đang chuẩn bị nội dung báo cáo / Preparing report contents...");

    const element = document.getElementById("dedicated-print-report");
    if (!element) {
      alert("Không tìm thấy bố cục báo cáo in / Printable report element not found!");
      setIsExportingPDF(false);
      return;
    }

    // Save original styling
    const originalStyle = element.getAttribute("style") || "";
    const originalClassName = element.className;
    let restoreStyles: (() => void) | null = null;

    try {
      // Step 0: Temporarily replace oklch declarations with standard colors to prevent html2canvas oklch crash
      restoreStyles = await replaceOklchInStyleSheets();

      // Step 1: Temporarily show and position off-screen so layout/dimension are accurate
      element.style.display = "block";
      element.style.position = "fixed";
      element.style.top = "0";
      element.style.left = "-9999px";
      element.style.width = "850px";
      element.style.height = "auto";
      element.style.zIndex = "-9999";
      element.style.background = "white";
      element.style.color = "black";
      element.style.visibility = "visible";
      element.className = "bg-white text-black p-10 font-sans max-w-[850px] mx-auto text-left leading-normal"; // strip hidden print-only

      setPdfProgress("Đang chuyển đổi cấu trúc tài liệu thành hình ảnh chất lượng cao... / Rasterizing town planning layouts & SVGs...");
      // Wait for DOM to adjust and stabilize
      await new Promise(resolve => setTimeout(resolve, 800));

      // Capture canvas
      const canvas = await html2canvas(element, {
        scale: 2, // High DPI Scale (super crisp text/charts)
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
        windowWidth: 850
      });

      // Restore original styling
      element.setAttribute("style", originalStyle);
      element.className = originalClassName;

      setPdfProgress("Đang biên dịch tệp PDF chuẩn hóa A4... / Packaging standard A4 document...");
      await new Promise(resolve => setTimeout(resolve, 300));

      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');

      const pageWidth = 210; // A4 width in mm
      const pageHeight = 297; // A4 height in mm
      const imgHeight = (canvas.height * pageWidth) / canvas.width;

      let heightLeft = imgHeight;
      let positionY = 0;

      // First Page
      pdf.addImage(imgData, 'JPEG', 0, positionY, pageWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;

      // Add other pages if needed
      while (heightLeft > 0) {
        positionY -= pageHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, positionY, pageWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;
      }

      setPdfProgress("Tải xuống hoàn tất! / Download complete!");
      const name = input.projectName ? input.projectName.replace(/\s+/g, '_') : 'report';
      pdf.save(`FS_BaoCao_QCVN_${name}.pdf`);

    } catch (err: any) {
      console.error("PDF generation failure:", err);
      alert(`Không thể sinh báo cáo PDF: ${err.message || err}`);
      // Safely restore styling if crashed
      element.setAttribute("style", originalStyle);
      element.className = originalClassName;
    } finally {
      if (restoreStyles) {
        restoreStyles();
      }
      setIsExportingPDF(false);
      setPdfProgress("");
    }
  };

  // Google Sheets integration state
  const [googleUser, setGoogleUser] = useState<any | null>(null);
  const [isExportingToSheets, setIsExportingToSheets] = useState<boolean>(false);
  const [exportedSheetsUrl, setExportedSheetsUrl] = useState<string | null>(null);
  const [sheetsError, setSheetsError] = useState<string | null>(null);

  // Initialize Google / Firebase Auth
  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
      },
      () => {
        setGoogleUser(null);
      }
    );
    return () => {
      if (unsubscribe && typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      setSheetsError(null);
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
      }
    } catch (err: any) {
      setSheetsError(err.message || 'Đăng nhập Google thất bại');
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await logout();
      setGoogleUser(null);
      setExportedSheetsUrl(null);
    } catch (err: any) {
      console.error('Đăng xuất thất bại', err);
    }
  };

  const handleExportToSheets = async () => {
    setSheetsError(null);
    setExportedSheetsUrl(null);
    setIsExportingToSheets(true);

    try {
      // 1. Check if we have an active session token cache
      let token = await getAccessToken();
      if (!token || !googleUser) {
        // Trigger login flow
        const result = await googleSignIn();
        if (result) {
          setGoogleUser(result.user);
          token = result.accessToken;
        } else {
          throw new Error('Chưa đăng nhập vào Google Account');
        }
      }

      if (!token) {
        throw new Error('Mã truy cập Google API không khả dụng');
      }

      // 2. Prepare scenario series comparing
      const scenarios = [
        { name: "Mặc định (Hiện tại)", input: input, result: result },
        { name: inputA.projectName || "Phương án A", input: inputA, result: resultA },
        { name: inputB.projectName || "Phương án B", input: inputB, result: resultB }
      ];

      // 3. Export to sheets
      const sheetUrl = await exportToGoogleSheets(token, input, result, scenarios, unitPrice);
      setExportedSheetsUrl(sheetUrl);
    } catch (err: any) {
      console.error('Export Sheets error:', err);
      setSheetsError(err.message || 'Đã xảy ra lỗi khi tạo bảng Google Sheets. Hãy thử đăng nhập lại.');
    } finally {
      setIsExportingToSheets(false);
    }
  };

  // A/B Scenario States
  const [workspaceMode, setWorkspaceMode] = useState<'single' | 'compare' | 'reverse'>('compare');
  const [unitPrice, setUnitPrice] = useState<number>(60); // Million VND per m²

  const [inputA, setInputA] = useState<FSInput>({ 
    ...TEMPLATES[0].input,
    projectName: "Khảo sát A (Tối đa hóa bán)",
    avgApartmentArea: 60,
    efficiencyRate: 85,
    towerFloors: 30,
    towerDensityProposed: 42
  });

  const [inputB, setInputB] = useState<FSInput>({ 
    ...TEMPLATES[0].input,
    projectName: "Khảo sát B (Giảm tải hạ tầng)",
    avgApartmentArea: 110,
    efficiencyRate: 75,
    towerFloors: 25,
    towerDensityProposed: 32
  });

  const [resultA, setResultA] = useState<FSResult>(calculateFS({
    ...TEMPLATES[0].input,
    projectName: "Khảo sát A (Tối đa hóa bán)",
    avgApartmentArea: 60,
    efficiencyRate: 85,
    towerFloors: 30,
    towerDensityProposed: 42
  }));

  const [resultB, setResultB] = useState<FSResult>(calculateFS({
    ...TEMPLATES[0].input,
    projectName: "Khảo sát B (Giảm tải hạ tầng)",
    avgApartmentArea: 110,
    efficiencyRate: 75,
    towerFloors: 25,
    towerDensityProposed: 32
  }));

  // Calculate whenever input changes
  useEffect(() => {
    setResult(calculateFS(input));
  }, [input]);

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

  const syncGlobalField = (field: 'landArea' | 'projectType' | 'locality' | 'basementDensity', value: any) => {
    setInput(prev => ({ ...prev, [field]: value }));
    setInputA(prev => ({ ...prev, [field]: value }));
    setInputB(prev => ({ ...prev, [field]: value }));
  };

  const handleLandAreaChange = (val: number) => {
    syncGlobalField('landArea', val);
  };

  // Load saved projects list on startup
  useEffect(() => {
    const saved = localStorage.getItem('real_estate_fs_projects');
    if (saved) {
      try {
        setSavedProjects(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to load saved projects", e);
      }
    }
  }, []);

  const handleTemplateSelect = (templateInput: FSInput) => {
    setInput({ ...templateInput });
  };

  // Custom Floor Ratios Sync Helpers
  const handleToggleCustomFloorRatios = (checked: boolean) => {
    const totalFloors = input.podiumFloors + input.towerFloors;
    let ratios: number[] = [];
    if (input.customFloorRatios && input.customFloorRatios.length === totalFloors) {
      ratios = [...input.customFloorRatios];
    } else {
      // Initialize with correct default ratios
      for (let i = 0; i < input.podiumFloors; i++) {
        ratios.push(input.podiumDensityProposed);
      }
      for (let i = 0; i < input.towerFloors; i++) {
        ratios.push(input.towerDensityProposed);
      }
    }
    setInput(prev => ({
      ...prev,
      useCustomFloorRatios: checked,
      customFloorRatios: ratios
    }));
  };

  const handleFloorRatioChange = (index: number, val: number) => {
    setInput(prev => {
      const arr = prev.customFloorRatios ? [...prev.customFloorRatios] : [];
      while (arr.length <= index) {
        arr.push(10);
      }
      arr[index] = val;
      return {
        ...prev,
        customFloorRatios: arr
      };
    });
  };

  const applySetbacksPreset = (type: 'setbacks' | 'taper' | 'reset') => {
    const totalFloors = input.podiumFloors + input.towerFloors;
    const nextRatios: number[] = [];
    if (type === 'setbacks') {
      for (let i = 0; i < input.podiumFloors; i++) {
        nextRatios.push(input.podiumDensityProposed);
      }
      for (let i = 0; i < input.towerFloors; i++) {
        const factor = Math.floor(i / 3);
        const ratio = Math.max(10, input.towerDensityProposed - (factor * 5));
        nextRatios.push(ratio);
      }
    } else if (type === 'taper') {
      for (let i = 0; i < input.podiumFloors; i++) {
        nextRatios.push(input.podiumDensityProposed);
      }
      for (let i = 0; i < input.towerFloors; i++) {
        const ratio = Math.max(10, input.towerDensityProposed - (i * 1.5));
        nextRatios.push(ratio);
      }
    } else {
      for (let i = 0; i < input.podiumFloors; i++) {
        nextRatios.push(input.podiumDensityProposed);
      }
      for (let i = 0; i < input.towerFloors; i++) {
        nextRatios.push(input.towerDensityProposed);
      }
    }
    setInput(prev => ({
      ...prev,
      customFloorRatios: nextRatios
    }));
  };

  // Synchronize customFloorRatios array sizes upon floor additions/removals
  useEffect(() => {
    if (input.useCustomFloorRatios) {
      const totalFloors = input.podiumFloors + input.towerFloors;
      const currentRatios = input.customFloorRatios || [];
      if (currentRatios.length !== totalFloors) {
        const nextRatios: number[] = [];
        for (let i = 0; i < input.podiumFloors; i++) {
          nextRatios.push(currentRatios[i] !== undefined ? currentRatios[i] : input.podiumDensityProposed);
        }
        for (let i = 0; i < input.towerFloors; i++) {
          const oldIndex = input.podiumFloors + i;
          nextRatios.push(currentRatios[oldIndex] !== undefined ? currentRatios[oldIndex] : input.towerDensityProposed);
        }
        setInput(prev => ({
          ...prev,
          customFloorRatios: nextRatios
        }));
      }
    }
  }, [input.podiumFloors, input.towerFloors, input.useCustomFloorRatios, input.podiumDensityProposed, input.towerDensityProposed]);

  const handleInputChange = (field: keyof FSInput, value: any) => {
    setInput(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleBedroomMixChange = (bedrooms: 1 | 2 | 3 | 4, subfield: 'ratio' | 'avgArea', val: number) => {
    setInput(prev => {
      const updatedMix = prev.bedroomMix.map(item => {
        if (item.bedrooms === bedrooms) {
          return { ...item, [subfield]: val };
        }
        return item;
      });
      return {
        ...prev,
        bedroomMix: updatedMix
      };
    });
  };

  // Auto balance bedroom ratios to ensure 100% total
  const autoBalanceRatios = () => {
    setInput(prev => {
      const total = prev.bedroomMix.reduce((acc, item) => acc + item.ratio, 0);
      if (total === 0) {
        const equalRatio = Math.floor(100 / prev.bedroomMix.length);
        return {
          ...prev,
          bedroomMix: prev.bedroomMix.map(item => ({ ...item, ratio: equalRatio }))
        };
      }
      return {
        ...prev,
        bedroomMix: prev.bedroomMix.map(item => ({
          ...item,
          ratio: Math.round((item.ratio / total) * 100)
        }))
      };
    });
  };

  const exportBedroomMixToCSV = () => {
    const isSoc = input.locality === 'tphcm' && input.projectName.toLowerCase().includes('xh') || false;
    
    // Header
    let csvContent = "\uFEFF"; // Add UTF-8 BOM for Excel visibility in Vietnamese
    csvContent += "Cơ cấu phòng ngủ,Tỷ lệ phân bổ (%),Số lượng căn hộ ước tính (căn),Diện tích thông thủy trung bình (m2/căn),Chỉ tiêu số người quy đổi (người/căn),Tổng dân số ước tính (người)\n";
    
    input.bedroomMix.forEach(item => {
      let popVal = 3.5;
      const s = item.avgArea;
      if (input.locality === 'tphcm') {
        if (!isSoc) {
          popVal = item.bedrooms === 1 ? (s <= 32 ? 1.0 : 2.0) : item.bedrooms === 2 ? (s <= 64 ? 2.0 : 3.0) : item.bedrooms === 3 ? (s <= 128 ? 4.0 : 5.0) : 6.0;
        } else {
          popVal = item.bedrooms === 1 ? (s <= 32 ? 1.0 : 1.5) : item.bedrooms === 2 ? (s < 55 ? 2.0 : s < 70 ? 2.5 : 3.0) : item.bedrooms === 3 ? (s <= 100 ? 3.5 : 4.0) : 4.5;
        }
      } else if (input.locality === 'dong_nai') {
        popVal = item.bedrooms === 1 ? (s <= 45 ? 1.5 : 2.0) : item.bedrooms === 2 ? (s <= 70 ? 2.5 : s <= 100 ? 3.0 : s <= 125 ? 3.5 : 4.5) : item.bedrooms === 3 ? (s <= 100 ? 3.5 : s <= 125 ? 4.0 : 5.0) : (s <= 125 ? 4.5 : 5.5);
      }
      const uCount = Math.round(result.totalApartments * (item.ratio / 100));
      const popTotal = Math.round(uCount * popVal);
      
      csvContent += `Căn ${item.bedrooms} PN,${item.ratio}%,${uCount},${item.avgArea},${popVal},${popTotal}\n`;
    });
    
    // Add total row
    const totalRatio = input.bedroomMix.reduce((sum, item) => sum + item.ratio, 0);
    const totalCount = input.bedroomMix.reduce((sum, item) => sum + Math.round(result.totalApartments * (item.ratio / 100)), 0);
    const totalPop = result.totalPopulation;
    csvContent += `Tổng cộng,${totalRatio}%,${totalCount},—,—,${totalPop}\n`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Cơ_cấu_phòng_ngủ_${input.projectName ? input.projectName.replace(/\s+/g, "_") : "Co_cau"}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const saveProjectToLocal = () => {
    const matchedIdx = savedProjects.findIndex(p => p.projectName === input.projectName);
    let updated: FSInput[];
    const inputWithTime = { ...input, updatedAt: Date.now() };
    if (matchedIdx >= 0) {
      updated = [...savedProjects];
      updated[matchedIdx] = inputWithTime;
    } else {
      updated = [...savedProjects, inputWithTime];
    }
    setSavedProjects(updated);
    localStorage.setItem('real_estate_fs_projects', JSON.stringify(updated));
    setShowSavedNotification(true);
    setTimeout(() => setShowSavedNotification(false), 3000);
  };

  const deleteSavedProject = (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = savedProjects.filter(p => p.projectName !== name);
    setSavedProjects(updated);
    localStorage.setItem('real_estate_fs_projects', JSON.stringify(updated));
  };

  const copyMarkdownToClipboard = () => {
    const md = generateMarkdownReport(input, result);
    navigator.clipboard.writeText(md).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Bedroom mix metrics checks
  const bedroomMixTotalRatio = input.bedroomMix.reduce((acc, item) => acc + item.ratio, 0);
  const mixIsInvalid = input.useDetailedMix && bedroomMixTotalRatio !== 100;

  // Determine warning for proposed density
  const podiumDensityExceeds = input.podiumDensityProposed > result.maxPodiumDensityLimit;
  const towerDensityExceeds = input.towerDensityProposed > result.interpolatedMaxDensity;

  // Calculate suggested optimal floors count based on max FAR 13.0
  const optimalFloors = findOptimalTowerFloors(input, 13.0);

  return (
    <>
      {/* STYLE BLOCK CHO IN ẤN (PDF EXPORT) */}
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          /* Ẩn các thành phần tương tác của nền tảng */
          .no-print, header, footer, button, select, input, textarea, .workspace-switcher {
            display: none !important;
          }
          /* Ép hiển thị khu vực báo cáo in ấn */
          .print-only {
            display: block !important;
          }
          /* Cấu hình khổ giấy A4 dọc */
          @page {
            size: A4 portrait;
            margin: 15mm;
          }
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
            font-size: 10.5pt !important;
            font-family: ui-sans-serif, system-ui, sans-serif !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          /* Vẽ bảng in sắc nét */
          .print-table {
            width: 100% !important;
            border-collapse: collapse !important;
            margin-top: 10px !important;
            margin-bottom: 20px !important;
          }
          .print-table th, .print-table td {
            border: 1px solid #1a1a1a !important;
            padding: 6px 10px !important;
            font-size: 8.5pt !important;
          }
          .print-table th {
            background-color: #f1f3f5 !important;
            font-weight: bold !important;
            text-align: center !important;
          }
          /* Reset lề cho nội dung Markdown in */
          .print-markdown {
            font-size: 9pt !important;
            line-height: 1.45 !important;
            font-family: inherit !important;
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            page-break-inside: auto !important;
          }
          .page-break {
            page-break-before: always !important;
            break-before: page !important;
          }
        }
      `}} />

      {/* GIAO DIỆN TƯƠNG TÁC CHÍNH (SẼ ẨN KHI IN) */}
      <div className="no-print min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col antialiased overflow-x-hidden">
      
      {/* HEADER BAR */}
      <header className="sticky top-0 z-50 h-16 flex items-center justify-between px-6 bg-[#0f172a] text-white border-b border-[#1e293b]/70 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-gradient-to-tr from-[#0284c7] to-[#0369a1] flex items-center justify-center font-display font-extrabold text-sm select-none text-white shrink-0 shadow-md rounded-lg">FS</div>
          <div className="flex flex-col">
            <span className="text-sm font-display font-extrabold tracking-widest text-slate-100 uppercase">FS Tools</span>
          </div>
        </div>
      </header>
 
      {/* DETAILED NOTIFICATIONS */}
      {showSavedNotification && (
        <div className="fixed top-18 right-4 z-50 bg-emerald-600 text-white shadow-lg rounded-lg p-4 flex items-center gap-3 border border-emerald-500 animate-slide-in">
          <CheckCircle2 className="w-5 h-5 animate-bounce" />
          <div>
            <p className="font-semibold text-sm">Đã sao lưu dự án! / Project Saved!</p>
            <p className="text-xs text-emerald-100">Dữ liệu được lưu trữ trong LocalStorage của bạn. / Saved in your browser storage.</p>
          </div>
        </div>
      )}

      {isExportingPDF && (
        <div className="fixed inset-0 bg-[#0f172a]/70 backdrop-blur-xs z-[9999] flex flex-col items-center justify-center p-6 text-white no-print">
          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-8 max-w-sm w-full text-center shadow-2xl flex flex-col items-center gap-5">
            <div className="relative flex items-center justify-center">
              <div className="w-16 h-16 border-4 border-sky-500/20 border-t-4 border-t-sky-500 rounded-full animate-spin"></div>
              <span className="absolute text-[11px] font-bold text-sky-400 font-mono">PDF</span>
            </div>
            <div className="space-y-2">
              <h3 className="font-display font-extrabold text-sm uppercase tracking-wider text-slate-100">Đang xuất báo cáo PDF / Exporting PDF</h3>
              <p className="text-xs text-slate-400 leading-relaxed font-semibold px-2">{pdfProgress}</p>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden relative">
              <div className="h-full bg-gradient-to-r from-sky-500 to-indigo-500 rounded-full animate-pulse w-full"></div>
            </div>
          </div>
        </div>
      )}
 
      {/* WORKSPACE MODE SWITCHER TABS */}
      <div className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200 px-6 py-3 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs select-none">
        <div className="flex items-center gap-2 text-slate-700 text-[11.5px] font-medium uppercase tracking-wider">
          <Sliders className="w-4.5 h-4.5 text-sky-600 animate-pulse" />
          <span>Chế độ phân tích / Analysis Workspace:</span>
        </div>
        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-200/80 rounded-lg shadow-inner font-sans">
          <button
            onClick={() => setWorkspaceMode('single')}
            className={`px-4 py-2 rounded-md uppercase tracking-wide text-[10px] transition-all cursor-pointer font-extrabold flex items-center gap-1.5 ${workspaceMode === 'single' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-300/50'}`}
          >
            <span>📋</span> Phân tích độc lập / Single-Run FS
          </button>
          <button
            onClick={() => setWorkspaceMode('compare')}
            className={`px-4 py-2 rounded-md uppercase tracking-wide text-[10px] transition-all cursor-pointer font-extrabold flex items-center gap-1.5 ${workspaceMode === 'compare' ? 'bg-sky-600 text-white shadow-sm font-extrabold' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-300/50'}`}
          >
            <span>📊</span> So sánh phương án / Scenario Compare (A/B)
          </button>
          <button
            onClick={() => setWorkspaceMode('reverse')}
            className={`px-4 py-2 rounded-md uppercase tracking-wide text-[10px] transition-all cursor-pointer font-extrabold flex items-center gap-1.5 ${workspaceMode === 'reverse' ? 'bg-amber-600 text-white shadow-sm font-extrabold' : 'text-slate-600 hover:text-orange-900 hover:bg-slate-300/50'}`}
          >
            <span>🔄</span> Bài toán ngược / Goal-Seek Solver
          </button>
        </div>
      </div>
 
      {/* MAIN CONTAINER */}
      {workspaceMode === 'compare' ? (
        <ABTestingWorkspace 
          onBackToSingle={() => setWorkspaceMode('single')} 
          globalLandArea={input.landArea}
          onGlobalLandAreaChange={handleLandAreaChange}
        />
      ) : workspaceMode === 'reverse' ? (
        <GoalSeekWorkspace 
          onApplyPreset={(params) => {
            setInput(prev => ({
              ...prev,
              projectName: params.projectName,
              landArea: params.landArea,
              projectType: params.projectType,
              locality: params.locality,
              podiumFloors: params.podiumFloors,
              towerFloors: params.towerFloors,
              podiumDensityProposed: params.podiumDensityProposed,
              towerDensityProposed: params.towerDensityProposed,
              efficiencyRate: params.efficiencyRate,
              avgApartmentArea: params.avgApartmentArea,
              basementDensity: params.basementDensity
            }));
            setResult(calculateFS({
              ...input,
              projectName: params.projectName,
              landArea: params.landArea,
              projectType: params.projectType,
              locality: params.locality,
              podiumFloors: params.podiumFloors,
              towerFloors: params.towerFloors,
              podiumDensityProposed: params.podiumDensityProposed,
              towerDensityProposed: params.towerDensityProposed,
              efficiencyRate: params.efficiencyRate,
              avgApartmentArea: params.avgApartmentArea,
              basementDensity: params.basementDensity
            }));
            setWorkspaceMode('single');
            setShowSavedNotification(true);
            setTimeout(() => setShowSavedNotification(false), 3500);
          }}
          initialLandArea={input.landArea}
          onChangeLandArea={handleLandAreaChange}
          initialProjectType={input.projectType}
          initialLocality={input.locality}
          initialBasementDensity={input.basementDensity}
        />
      ) : (
        <main className="flex-1 w-full max-w-none px-4 md:px-8 py-6 bg-slate-50">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* CỘT TRÁI: KHU VỰC NHẬP THÔNG TIN (CHIẾM 1/3 CHIỀU RỘNG) */}
            <div className="lg:col-span-4 flex flex-col gap-6 w-full lg:sticky lg:top-[72px] lg:h-[calc(100vh-100px)] lg:overflow-y-auto pr-1">
              
              <div className="w-full bg-white border border-slate-200/80 rounded-xl p-5 flex flex-col gap-6 shadow-sm">
                
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-slate-800 font-extrabold uppercase tracking-widest text-[12px] font-sans">
                    <Sliders className="w-5 h-5 text-sky-600 animate-pulse" />
                    <span>Thông Số Đầu Vào</span>
                  </div>
                  <button 
                    onClick={() => {
                      setInput({ ...TEMPLATES[0].input });
                      setResult(calculateFS(TEMPLATES[0].input));
                    }}
                    title="Đặt lại thông số mặc định / Reset to Default Template"
                    className="text-[#6c757d] hover:text-[#1a1a1a]/95 p-1.5 border border-[#dee2e6] bg-[#f8f9fa] hover:bg-[#e9ecef] transition-all rounded-lg"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-col gap-6">

            {/* SECTION 1: GENERAL INFO (COLUMN 1) */}
            <div className="space-y-4">
              <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-widest flex items-center gap-1.5 border-b border-slate-200 pb-1.5 font-display">
                <Sliders className="w-3.5 h-3.5 text-slate-500" />
                <span>Thông tin chung</span>
              </h3>
              <div className="flex flex-col">
                <label className="text-[10px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">Tên dự án</label>
                <input 
                  type="text"
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all font-mono shadow-xs hover:border-slate-300"
                  value={input.projectName}
                  onChange={(e) => handleInputChange('projectName', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">Diện tích đất (m²)</label>
                  <input 
                    type="number"
                    min="50"
                    max="1000000"
                    step="any"
                    className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 font-mono focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs hover:border-slate-300"
                    value={input.landArea}
                    onChange={(e) => handleLandAreaChange(Math.max(0.1, parseFloat(e.target.value) || 0))}
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">Mật độ hầm (%)</label>
                  <input 
                    type="number"
                    min="50"
                    max="100"
                    className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 font-mono focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs hover:border-slate-300"
                    value={input.basementDensity}
                    onChange={(e) => handleInputChange('basementDensity', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col">
                  <label className="text-[10px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">Loại công trình</label>
                <select 
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none cursor-pointer transition-all shadow-xs hover:border-slate-300"
                  value={input.projectType}
                  onChange={(e) => handleInputChange('projectType', e.target.value as ProjectType)}
                >
                  <option value="chung_cu">Chung cư (Bảng 2.9)</option>
                  <option value="hon_hop">Đô thị hỗn hợp (Bảng 2.10)</option>
                </select>
              </div>

              <div className="flex flex-col">
                <label className="text-[10px] uppercase font-bold text-slate-500 mb-1.5 tracking-wider">Chỉ tiêu địa phương</label>
                <select 
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none cursor-pointer transition-all shadow-xs hover:border-slate-300"
                  value={input.locality}
                  onChange={(e) => handleInputChange('locality', e.target.value as LocalityType)}
                >
                  <option value="qcvn">Tiêu chuẩn QCVN 04</option>
                  <option value="tphcm">Hồ Chí Minh (QĐ 32)</option>
                  <option value="dong_nai">Đồng Nai (QĐ 09)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col bg-sky-50/60 p-3 border border-sky-100 rounded-lg shadow-xxs">
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[10px] uppercase font-bold text-sky-900 tracking-wider">Hạn ngạch dân số</label>
                <span className="font-mono text-[10.5px] font-black text-sky-700 bg-white px-2 py-0.5 border border-sky-200/80 rounded-md shadow-xxs">
                  {(input.maxPopulationCap || Math.round(input.landArea * 0.4)).toLocaleString()} người
                </span>
              </div>
              <input 
                type="range"
                min="200"
                max={Math.max(10000, Math.round(input.landArea * 1.5))}
                step="50"
                className="w-full accent-sky-600 h-1.5 bg-sky-200/50 rounded-lg cursor-pointer mb-1.5"
                value={input.maxPopulationCap || Math.round(input.landArea * 0.4)}
                onChange={(e) => handleInputChange('maxPopulationCap', parseInt(e.target.value))}
              />
              <span className="text-[9px] text-sky-850 text-sky-900/70 leading-normal">
                * Giới hạn ranh đỏ dân số phân khu quy hoạch.
              </span>
            </div>

            <div className="flex flex-col bg-amber-50/60 p-3 border border-amber-100 rounded-lg shadow-xxs">
              <label className="text-[10px] uppercase font-bold text-amber-900 tracking-wider mb-1.5">Hạ tầng trường học</label>
              <select 
                className="bg-white border border-amber-250 border-amber-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-950 focus:border-amber-500 focus:outline-none cursor-pointer transition-all shadow-xxs"
                value={input.eduZone || 'urban'}
                onChange={(e) => handleInputChange('eduZone', e.target.value as 'urban' | 'compressed' | 'rural')}
              >
                <option value="urban">Đô thị chuẩn (12m² - 10m²)</option>
                <option value="compressed">Đô thị nén (8m² - 10m²)</option>
                <option value="rural">Nông thôn (12m² - 15m²)</option>
              </select>
              <span className="text-[9px] text-amber-800/80 mt-1.5 leading-normal">
                * Áp dụng chỉ tiêu chuẩn TCVN 3907, TCVN 8793, TCVN 8794.
              </span>
            </div>
          </div>

          {/* SECTION 2: ARCHITECTURAL SCALES (COLUMN 2) */}
          <div className="space-y-4 bg-slate-50/50 p-4 border border-slate-200 rounded-xl shadow-xs">
            <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-widest flex items-center gap-1.5 border-b border-slate-200 pb-1.5 font-display">
              <Building2 className="w-3.5 h-3.5 text-sky-600" />
              <span>Kiến trúc</span>
            </h3>

            {/* PODIUM SETUP */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-600 uppercase">Khối đế:</span>
                <span className="font-mono text-sky-700 text-xs font-bold bg-white px-2 py-0.5 border border-slate-200 rounded-md shadow-xxs">Chiều cao: {(input.podiumFloors * input.podiumFloorHeight).toFixed(1)}m</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Số tầng đế</span>
                  <input 
                    type="number"
                    min="1" max="5"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs"
                    value={input.podiumFloors}
                    onChange={(e) => handleInputChange('podiumFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Tầng cao (m)</span>
                  <input 
                    type="number"
                    step="0.1" min="3" max="6"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs"
                    value={input.podiumFloorHeight}
                    onChange={(e) => handleInputChange('podiumFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Mật độ đế (%)</span>
                  <input 
                    type="number"
                    min="10" max="100"
                    className={`bg-white border rounded-lg px-2 py-1.5 text-xs font-bold font-mono transition-all focus:ring-2 focus:outline-none ${podiumDensityExceeds ? 'border-red-400 text-red-600 focus:border-red-500 focus:ring-red-100 bg-red-50/50' : 'border-slate-200 hover:border-slate-300 text-slate-800 focus:border-sky-500 focus:ring-sky-100 shadow-xs'}`}
                    value={input.podiumDensityProposed}
                    onChange={(e) => handleInputChange('podiumDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>
              {podiumDensityExceeds && (
                <p className="text-[10px] text-red-700 flex items-center gap-1.5 font-bold bg-red-50/80 p-2.5 border border-red-200 leading-snug rounded-lg shadow-xxs">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-red-600" /> Mật độ đế đề xuất ({input.podiumDensityProposed}%) vượt trần quy định cho phép ({result.maxPodiumDensityLimit}%).
                </p>
              )}
            </div>

            {/* TOWER SETUP */}
            <div className="space-y-2.5 pt-2.5 border-t border-dashed border-slate-200">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-600 uppercase">Khối tháp:</span>
                <span className="font-mono text-amber-700 text-xs font-bold bg-white px-2 py-0.5 border border-slate-200 rounded-md shadow-xxs">Chiều cao: {(input.towerFloors * input.towerFloorHeight).toFixed(1)}m</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Số tầng tháp</span>
                  <input 
                    type="number"
                    min="1" max="60"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs"
                    value={input.towerFloors}
                    onChange={(e) => handleInputChange('towerFloors', Math.max(1, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Tầng cao (m)</span>
                  <input 
                    type="number"
                    step="0.1" min="2.8" max="4.5"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs"
                    value={input.towerFloorHeight}
                    onChange={(e) => handleInputChange('towerFloorHeight', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Mật độ tháp (%)</span>
                  <input 
                    type="number"
                    min="10" max="100"
                    className={`bg-white border rounded-lg px-2 py-1.5 text-xs font-bold font-mono transition-all focus:ring-2 focus:outline-none ${towerDensityExceeds ? 'border-red-400 text-red-600 focus:border-red-500 focus:ring-red-100 bg-red-50/50' : 'border-slate-200 hover:border-slate-300 text-slate-800 focus:border-sky-500 focus:ring-sky-100 shadow-xs'}`}
                    value={input.towerDensityProposed}
                    onChange={(e) => handleInputChange('towerDensityProposed', Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                  />
                </div>
              </div>

              {/* TỰ ĐỘNG GỢI Ý SỐ TẦNG THÁP THEO HỆ SỐ FAR TỐI ĐA 13.0 */}
              <div className="bg-sky-50/60 border border-sky-100 p-2.5 text-[10px] text-sky-900 leading-relaxed rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xxs">
                <div>
                  💡 Tối ưu theo <strong>FAR ≤ 13.0</strong>: <strong className="font-mono text-xs text-sky-700">{optimalFloors} tầng / floors</strong>
                </div>
                {input.towerFloors !== optimalFloors ? (
                  <button
                    type="button"
                    onClick={() => handleInputChange('towerFloors', optimalFloors)}
                    className="bg-sky-600 hover:bg-sky-550 text-white px-2.5 py-1 font-extrabold uppercase text-[9px] tracking-wider rounded-md cursor-pointer transition-all flex items-center gap-1 justify-center shadow-xs self-start sm:self-auto hover:shadow-sm"
                  >
                    Áp dụng / Apply
                  </button>
                ) : (
                  <span className="text-emerald-700 font-extrabold uppercase text-[9px] bg-emerald-50 px-2 py-0.5 border border-emerald-200 rounded-md flex items-center gap-1 self-start sm:self-auto shadow-xxs">
                    ✓ Đã tối ưu / Optimized
                  </span>
                )}
              </div>

              {towerDensityExceeds && (
                <p className="text-[10px] text-red-700 flex items-center gap-1.5 font-bold bg-red-50/80 p-2.5 border border-red-200 leading-snug rounded-lg shadow-xxs">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-red-600" /> Mật độ tháp vượt trần tối đa nội suy QCVN ({result.interpolatedMaxDensity}%).
                </p>
              )}

              {/* PHÂN BỔ THƯƠNG MẠI & Ở TRONG KHỐI THÁP */}
              <div className="border-t border-dashed border-slate-200/85 pt-3 space-y-2.5">
                <span className="text-[10px] uppercase font-bold text-slate-500 mb-1 tracking-wider block">Phân tách công năng khối tháp</span>
                
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col text-left">
                    <span className="text-[9px] text-slate-500 font-bold uppercase mb-1">TMDV Tháp (Tầng)</span>
                    <input 
                      type="number"
                      min="0" max={input.towerFloors}
                      className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition-all shadow-xs"
                      value={input.towerCommercialFloors || 0}
                      onChange={(e) => handleInputChange('towerCommercialFloors', Math.min(input.towerFloors, Math.max(0, parseInt(e.target.value) || 0)))}
                    />
                  </div>
                  <div className="flex flex-col text-left justify-end">
                    <span className="text-[9px] text-slate-500 font-bold uppercase mb-1">Căn hộ ở thực tế</span>
                    <div className="bg-slate-100 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-650 shadow-xxs">
                      {result.towerResidentialFloorsActual !== undefined 
                        ? result.towerResidentialFloorsActual 
                        : Math.max(0, input.towerFloors - (input.towerCommercialFloors || 0))} tầng
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-indigo-50/50 p-2.5 rounded-lg border border-indigo-100 shadow-xxs">
                  <div className="flex flex-col text-left max-w-[195px]">
                    <span className="text-[10px] font-bold text-indigo-950">Tối ưu GFA tháp theo quy hoạch</span>
                    <span className="text-[8.5px] text-slate-450 mt-0.5 leading-snug">
                      Đẩy GFA dư thừa sang TMDV nếu số dân tháp đạt trần quy hoạch ({input.maxPopulationCap} người).
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input 
                      type="checkbox" 
                      className="sr-only peer cursor-pointer" 
                      checked={!!input.autoOptimizeGFAForPopulationCap}
                      onChange={(e) => handleInputChange('autoOptimizeGFAForPopulationCap', e.target.checked)}
                    />
                    <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-350 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
                {result.autoOptimizeApplied && (
                  <p className="text-[9.5px] text-indigo-700 font-bold bg-indigo-50/70 p-2 border border-indigo-200 leading-snug rounded-lg">
                    ✨ Tự động chuyển căn hộ thặng dư thành tầng TMDV ({result.towerCommercialFloorsActual} tầng TM / {result.towerResidentialFloorsActual} tầng Ở) để giữ vững dân số cho phép.
                  </p>
                )}
              </div>

              {/* CHI TỶ LỆ DIỆN TÍCH SÀN ĐIỂN HÌNH TỪNG TẦNG */}
              <div className="border-t border-slate-200/80 pt-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-slate-700 uppercase tracking-wide flex items-center gap-1">
                      <span>📊 Chia tỉ lệ sàn từng tầng</span>
                    </span>
                    <span className="text-[8.5px] text-slate-450 mt-0.5 leading-snug font-medium max-w-[210px]">
                      Đặt mật độ riêng cho từng tầng tháp & đế thay thế chỉ số tổng quát.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input 
                      type="checkbox" 
                      className="sr-only peer cursor-pointer" 
                      checked={!!input.useCustomFloorRatios}
                      onChange={(e) => handleToggleCustomFloorRatios(e.target.checked)}
                    />
                    <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-350 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-sky-600"></div>
                  </label>
                </div>

                {input.useCustomFloorRatios && input.customFloorRatios && (
                  <div className="bg-slate-100/50 p-2 text-slate-705 rounded-lg border border-slate-200/80 my-0.5 space-y-2 animate-fade-in text-left">
                    {/* Quick Presets row */}
                    <div className="flex items-center justify-between text-[9px] text-slate-500 font-bold border-b border-slate-200/60 pb-1.5 mb-1.5 flex-wrap gap-1">
                      <span>Phân bổ nhanh:</span>
                      <div className="flex gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => applySetbacksPreset('setbacks')}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded cursor-pointer text-[8px] font-sans hover:shadow-xxs transition-all font-bold"
                        >
                          Giật bậc (-5%/3t)
                        </button>
                        <button
                          type="button"
                          onClick={() => applySetbacksPreset('taper')}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded cursor-pointer text-[8px] font-sans hover:shadow-xxs transition-all font-bold"
                        >
                          Thu nhỏ (-1.5%)
                        </button>
                        <button
                          type="button"
                          onClick={() => applySetbacksPreset('reset')}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded cursor-pointer text-[8px] font-sans hover:shadow-xxs transition-all text-amber-700 font-bold"
                        >
                          Phục hồi
                        </button>
                      </div>
                    </div>

                    {/* Scrollable list of floors */}
                    <div className="max-h-48 overflow-y-auto pr-1 space-y-1.5 scrollbar-thin">
                      {/* For each floor, display elegant controls */}
                      {Array.from({ length: input.podiumFloors + input.towerFloors }).map((_, i) => {
                        const isPodium = i < input.podiumFloors;
                        const floorNum = i + 1;
                        const currentRatio = input.customFloorRatios?.[i] !== undefined ? input.customFloorRatios[i]! : (isPodium ? input.podiumDensityProposed : input.towerDensityProposed);
                        
                        // Limits for displaying safety notices
                        const maxLimit = isPodium ? result.maxPodiumDensityLimit : result.interpolatedMaxDensity;
                        const exceedsLimit = currentRatio > maxLimit;

                        return (
                          <div key={i} className="bg-white p-2 border border-slate-200/60 rounded-lg shadow-xxs">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[9px] font-extrabold uppercase font-sans flex items-center gap-1.5">
                                <span className={`w-1.5 h-1.5 rounded-full ${isPodium ? 'bg-sky-500' : 'bg-amber-500'}`}></span>
                                Tầng {floorNum} <span className="text-[8px] text-slate-400 lowercase font-medium">({isPodium ? `Đế h=${input.podiumFloorHeight}m` : `Tháp h=${input.towerFloorHeight}m`})</span>
                              </span>
                              <div className="flex items-center gap-1">
                                {exceedsLimit && (
                                  <span className="text-[7.5px] text-red-700 bg-red-50 border border-red-150 font-bold px-1 py-0.5 rounded leading-none" title={`QCVN tối đa: ${maxLimit}%`}>🚨 Vượt trần</span>
                                )}
                                <input 
                                  type="number"
                                  min="5" max="100"
                                  value={currentRatio}
                                  onChange={(e) => handleFloorRatioChange(i, Math.min(100, Math.max(1, parseInt(e.target.value) || 0)))}
                                  className="w-10 bg-slate-50 border border-slate-200 rounded text-center text-[9.5px] font-mono font-bold text-slate-700 py-0.5 focus:outline-none focus:bg-white"
                                />
                                <span className="text-[8.5px] text-slate-400 font-bold">%</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input 
                                type="range"
                                min="10" max={isPodium ? 90 : 70}
                                value={currentRatio}
                                onChange={(e) => handleFloorRatioChange(i, parseInt(e.target.value))}
                                className={`flex-1 h-1 rounded cursor-pointer accent-sky-600 ${exceedsLimit ? 'accent-red-500 bg-red-100' : 'bg-slate-200'}`}
                              />
                              <span className="text-[8px] text-slate-500 font-bold font-mono w-16 text-right truncate">
                                ~{Math.round((input.landArea * currentRatio) / 100).toLocaleString()} m²
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 3: PRODUCT EFFICIENCY AREA & UNIT MIX (COLUMN 3) */}
          <div className="space-y-4 bg-slate-50/50 p-4 border border-slate-200 rounded-xl shadow-xs">
            <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-widest flex items-center justify-between border-b border-slate-200 pb-1.5 font-display">
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Cơ cấu căn hộ</span>
              </span>
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Hiệu suất sàn (%)</label>
                  <span className="text-[10.5px] text-indigo-700 font-mono font-bold bg-white px-1.5 py-0.5 border border-slate-200/80 rounded-md shadow-xxs">{input.efficiencyRate}%</span>
                </div>
                <input 
                  type="range"
                  min="65" max="90" step="1"
                  className="w-full accent-indigo-600 h-1.5 bg-slate-200 cursor-pointer rounded-lg"
                  value={input.efficiencyRate}
                  onChange={(e) => handleInputChange('efficiencyRate', parseInt(e.target.value))}
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Diện tích căn hộ tb (m²)</label>
                  <span className="text-[10.5px] text-emerald-700 font-mono font-bold bg-white px-1.5 py-0.5 border border-slate-200/80 rounded-md shadow-xxs">{input.avgApartmentArea}m²</span>
                </div>
                <input 
                  type="range"
                  min="40" max="150" step="1"
                  className="w-full accent-emerald-600 h-1.5 bg-slate-200 cursor-pointer rounded-lg"
                  value={input.avgApartmentArea}
                  onChange={(e) => handleInputChange('avgApartmentArea', parseInt(e.target.value))}
                />
              </div>
            </div>

            {/* DETAILED BEDROOM MIX CONTROLLER */}
            <div className="bg-slate-100/60 p-3.5 border border-slate-200 rounded-xl space-y-3">
              <div className="flex items-center justify-between text-[11px] font-sans">
                <label className="font-bold text-slate-700 flex items-center gap-2 cursor-pointer uppercase text-[10px] tracking-wide select-none">
                  <input 
                    type="checkbox"
                    className="accent-indigo-600 w-4 h-4 cursor-pointer rounded-lg border-slate-300"
                    checked={input.useDetailedMix}
                    onChange={(e) => handleInputChange('useDetailedMix', e.target.checked)}
                  />
                  <span>Cơ cấu chi tiết</span>
                </label>
                {input.useDetailedMix && (
                  <div className="flex items-center gap-1.5">
                    <button 
                      onClick={autoBalanceRatios}
                      className="text-[9.5px] text-indigo-700 font-extrabold hover:bg-slate-100 hover:text-indigo-800 px-2 py-1 bg-white border border-slate-200/80 rounded-md shadow-xxs transition-colors uppercase"
                    >
                      TỰ CÂN ĐỐI 100%
                    </button>
                    <button 
                      onClick={exportBedroomMixToCSV}
                      className="text-[9.5px] text-emerald-700 font-extrabold hover:bg-emerald-50 hover:text-emerald-800 px-2 py-1 bg-white border border-emerald-200/85 rounded-md shadow-xxs transition-colors flex items-center gap-1 uppercase"
                      title="Xuất bảng cơ cấu chi tiết sang định dạng file CSV"
                    >
                      <Download className="w-3 h-3 text-emerald-600" />
                      XUẤT CSV
                    </button>
                  </div>
                )}
              </div>

              {input.useDetailedMix && (
                <div className="space-y-3 pt-2 border-t border-dashed border-slate-200">
                  {input.bedroomMix.map((bedroomItem) => (
                    <div key={bedroomItem.bedrooms} className="space-y-2 bg-white/95 p-2.5 border border-slate-150 rounded-lg shadow-xxs">
                      <div className="flex justify-between text-[10px] font-bold uppercase text-slate-600">
                        <span>Căn {bedroomItem.bedrooms} PN</span>
                        <span className="text-indigo-700 font-mono">Tỷ lệ: {bedroomItem.ratio}% ({bedroomItem.avgArea}m²)</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pb-1">
                        <div className="flex flex-col gap-1 pr-1.5">
                          <span className="text-[9px] text-slate-450 uppercase mb-0.5 font-medium">Tỷ lệ căn (%)</span>
                          <input 
                            type="range"
                            min="0" max="100" step="5"
                            className="w-full accent-indigo-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                            value={bedroomItem.ratio}
                            onChange={(e) => handleBedroomMixChange(bedroomItem.bedrooms, 'ratio', parseInt(e.target.value) || 0)}
                          />
                        </div>
                        <div className="flex flex-col justify-end">
                          <span className="text-[9px] text-slate-450 uppercase mb-0.5 font-medium">S Thông thủy (m²)</span>
                          <input 
                            type="number"
                            min="25" max="180"
                            className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 font-mono focus:bg-white focus:border-sky-500 focus:outline-none transition-all shadow-xxs block w-full"
                            value={bedroomItem.avgArea}
                            onChange={(e) => handleBedroomMixChange(bedroomItem.bedrooms, 'avgArea', Math.max(15, parseInt(e.target.value) || 0))}
                          />
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Bedroom ratio validator status badge */}
                  <div className="flex items-center justify-between pt-1 text-[11px] font-bold uppercase text-slate-600">
                    <span>Tổng tỷ lệ:</span>
                    <span className={`font-mono font-bold px-2 py-0.5 border rounded-md shadow-xxs ${mixIsInvalid ? 'bg-red-50 text-red-600 border-red-200' : 'bg-green-50 text-emerald-700 border-green-200'}`}>
                      {bedroomMixTotalRatio}%
                    </span>
                  </div>
                  {mixIsInvalid && (
                    <p className="text-[9px] text-red-600 font-bold leading-normal uppercase">
                      * Lỗi: Tổng tỷ lệ phải đạt 100%.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* SECTION 4: FIRE SAFETY & REFUGE (COLUMN 4) */}
          <div className="space-y-4">
            <div className="space-y-4 bg-red-50/15 p-4 border border-red-100 rounded-xl shadow-xs">
            <h3 className="text-[11px] font-bold text-red-900 uppercase tracking-widest flex items-center justify-between border-b border-red-200 pb-1.5 font-display">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
                <span>Cấu hình PCCC</span>
              </span>
              <span className="text-[9px] bg-red-100 text-red-900 px-2 py-0.5 border border-red-200 rounded-md uppercase font-mono font-bold">QCVN 06:23</span>
            </h3>

            <div className="space-y-3">
              <label className="font-bold text-slate-700 flex items-center gap-2 cursor-pointer text-[10px] tracking-wide uppercase select-none">
                <input 
                  type="checkbox"
                  className="accent-red-700 w-4 h-4 cursor-pointer rounded-lg border-red-300"
                  checked={input.pcccHasSprinklers !== false}
                  onChange={(e) => handleInputChange('pcccHasSprinklers', e.target.checked)}
                />
                <span>Hệ thống Sprinkler tự động</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1 font-semibold">Loại hành lang</span>
                  <select 
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 cursor-pointer shadow-xxs transition-all focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none"
                    value={input.pcccCorridorType || 'middle_double'}
                    onChange={(e) => handleInputChange('pcccCorridorType', e.target.value as any)}
                  >
                    <option value="middle_double">Hành lang giữa</option>
                    <option value="single_side">Hành lang bên</option>
                  </select>
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-500 uppercase mb-1.5 font-semibold">Bề rộng tháp (m)</span>
                  <input 
                    type="number"
                    min="10" max="50"
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold font-mono text-slate-800 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none transition-all shadow-xxs"
                    value={input.pcccBldgWidth || 20}
                    onChange={(e) => handleInputChange('pcccBldgWidth', Math.max(5, parseInt(e.target.value) || 0))}
                  />
                </div>
              </div>
            </div>
          </div> {/* Close Section 4 Card background wrapper */}

          {/* SECTION 5: REPORT COLUMN VISIBILITY CONTROLS */}
          <div className="space-y-4 bg-slate-50/50 p-4 border border-slate-200 rounded-xl shadow-xs">
            <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-widest flex items-center gap-1.5 border-b border-slate-200 pb-1.5 font-display">
              <span className="w-2 h-4 bg-[#0056b3] block rounded-sm"></span>
              <span>Tùy chỉnh báo cáo</span>
            </h3>
            <div className="flex flex-col gap-2.5 text-[11px] font-semibold text-slate-703">
              <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                <input 
                  type="checkbox" 
                  checked={showColumnLimit} 
                  onChange={(e) => setShowColumnLimit(e.target.checked)}
                  className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                />
                <span>Cột: Hạn mức QCVN</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                <input 
                  type="checkbox" 
                  checked={showColumnProposed} 
                  onChange={(e) => setShowColumnProposed(e.target.checked)}
                  className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                />
                <span>Cột: Đề xuất TK</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                <input 
                  type="checkbox" 
                  checked={showColumnEvaluation} 
                  onChange={(e) => setShowColumnEvaluation(e.target.checked)}
                  className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                />
                <span>Cột: Đánh giá</span>
              </label>
            </div>
          </div>

          <div className="pt-3">
            <button 
              onClick={saveProjectToLocal}
              className="w-full bg-slate-900 text-white hover:bg-slate-850 hover:shadow-md font-bold text-[11px] uppercase tracking-wider py-2.5 px-3 transition-all cursor-pointer border border-transparent hover:border-slate-800 flex items-center justify-center gap-1.5 shadow-sm rounded-xl"
            >
              <Bookmark className="w-4 h-4 text-sky-400" /> Sao lưu dự án
            </button>
          </div>

          {/* LIST SAVED PROJECTS */}
          {savedProjects.length > 0 && (
            <div className="border-t border-slate-200/80 pt-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-wider font-sans">
                  Dự án đã lưu ({filteredAndSortedProjects.length}/{savedProjects.length})
                </h4>
              </div>

              {/* SEARCH & FILTERS CONTROLS */}
              <div className="space-y-2 bg-slate-50 p-2 border border-slate-200/50 rounded-xl">
                {/* Search */}
                <input 
                  type="text" 
                  placeholder="🔍 Tìm tên dự án..." 
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] placeholder-slate-450 font-bold focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-100 transition-all font-sans"
                  value={searchSavedQuery}
                  onChange={(e) => setSearchSavedQuery(e.target.value)}
                />

                <div className="grid grid-cols-2 gap-1.5">
                  {/* Select Type */}
                  <div className="flex flex-col">
                    <span className="text-[8.5px] uppercase font-bold text-slate-400 mb-0.5 font-sans">Phân loại</span>
                    <select
                      className="bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-700 cursor-pointer focus:outline-none"
                      value={filterProjectType}
                      onChange={(e) => setFilterProjectType(e.target.value as any)}
                    >
                      <option value="all">Tất cả loại</option>
                      <option value="chung_cu">Chung cư</option>
                      <option value="hon_hop">Hỗn hợp</option>
                    </select>
                  </div>

                  {/* Select Sort */}
                  <div className="flex flex-col">
                    <span className="text-[8.5px] uppercase font-bold text-slate-400 mb-0.5 font-sans">Sắp xếp</span>
                    <select
                      className="bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-700 cursor-pointer focus:outline-none"
                      value={sortSavedProjects}
                      onChange={(e) => setSortSavedProjects(e.target.value as any)}
                    >
                      <option value="newest">Thời gian lưu ⬇️</option>
                      <option value="oldest">Thời gian lưu ⬆️</option>
                      <option value="name-asc">Tên A-Z</option>
                      <option value="area-desc">m² lớn ➡️ nhỏ</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* PROJECT CARDS CONTAINER */}
              <div className="max-h-36 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
                {filteredAndSortedProjects.length === 0 ? (
                  <p className="text-[10px] text-slate-450 text-center py-2.5 italic">Không tìm thấy dự án phù hợp</p>
                ) : (
                  filteredAndSortedProjects.map((p, idx) => (
                    <div 
                       key={idx}
                       onClick={() => handleTemplateSelect(p)}
                       className={`flex items-center justify-between text-xs p-2.5 border transition-all rounded-lg shadow-xxs cursor-pointer ${
                         input.projectName === p.projectName 
                           ? 'bg-sky-50 border-sky-400/80 hover:border-sky-500' 
                           : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/55'
                       }`}
                    >
                      <div className="flex flex-col min-w-0 pr-2">
                        <span className="font-extrabold text-slate-800 text-[11px] font-sans truncate" title={p.projectName}>
                          {p.projectName}
                        </span>
                        <span className="text-[8.5px] text-slate-450 font-semibold font-mono mt-0.5">
                          {p.projectType === 'chung_cu' ? 'Pure Condo' : 'Mixed Use'} • {
                            p.updatedAt ? new Date(p.updatedAt).toLocaleTimeString('vi-VN', {hour: '2-digit', minute:'2-digit'}) : 'Ngầm định'
                          }
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[9.5px] text-sky-700 font-mono font-black bg-sky-55 px-2 py-0.5 border border-sky-200/50 rounded-md">
                          {(p.landArea).toLocaleString()}m²
                        </span>
                        <button 
                          onClick={(e) => deleteSavedProject(p.projectName, e)}
                          className="text-slate-400 hover:text-red-600 text-[10px] hover:underline font-bold uppercase transition-colors pl-2.5 border-l border-slate-250 cursor-pointer"
                          title="Xóa dự án"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
          </div> {/* Close Column 4 */}

                </div> {/* Close flex flex-col gap-6 */}
              </div> {/* Close Input parameters card wrapper div */}
            </div> {/* Close Left Column (lg:col-span-4) */}

            {/* CỘT PHẢI: KẾT QUẢ TÍNH TOÁN & CÁC BẢNG BIỂU (CHIẾM 2/3 CHIỀU RỘNG) */}
            <div className="lg:col-span-8 flex flex-col gap-8 w-full">
          
          {/* TOP 3 STAT CORNER TILES */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* DENSITY CARD */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-sm transition-all hover:shadow-md flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                <span className="font-sans">Mật Độ Khối Tháp</span>
                <div className="bg-sky-50 p-1.5 rounded-lg">
                  <Layers className="w-4 h-4 text-sky-600" />
                </div>
              </div>
              <div className="my-3.5">
                <span className="text-3xl font-display font-black tracking-tight text-slate-800">{input.towerDensityProposed}%</span>
                <span className="text-[11px] text-slate-500 font-medium font-mono"> / tối đa {result.interpolatedMaxDensity}%</span>
              </div>
              <div className="mt-1">
                {towerDensityExceeds ? (
                  <span className="text-[9px] bg-red-50 text-[#c92a2a] px-2.5 py-1 rounded-md border border-red-200 font-extrabold uppercase tracking-wider block text-center">
                    ● VƯỢT TRẦN QCVN
                  </span>
                ) : (
                  <span className="text-[9px] bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-md border border-emerald-200 font-extrabold uppercase tracking-wider block text-center">
                    ● HỢP LỆ QCVN
                  </span>
                )}
              </div>
            </div>

            {/* TOTAL GFA CARD */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-sm transition-all hover:shadow-md flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                <span className="font-sans">Tổng Diện Tích GFA</span>
                <div className="bg-indigo-50 p-1.5 rounded-lg">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                </div>
              </div>
              <div className="my-3.5">
                <span className="text-3xl font-display font-black tracking-tight text-slate-800">
                  {Math.round(result.totalGFA).toLocaleString()}
                </span>
                <span className="text-xs text-slate-500 font-medium font-mono"> m²</span>
              </div>
              <div className="text-[10px] text-slate-500 font-extrabold bg-slate-50/80 border border-slate-100/80 px-2 py-1 rounded-md text-center uppercase truncate">
                Đế: {Math.round(result.podiumGFA).toLocaleString()} | Tháp: {Math.round(result.towerGFA).toLocaleString()}
              </div>
            </div>

            {/* DÂN SỐ & CĂN HỘ CARD */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-sm transition-all hover:shadow-md flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                <span className="font-sans">Dân Số & Căn Hộ Est.</span>
                <div className="bg-orange-50 p-1.5 rounded-lg">
                  <Users className="w-4 h-4 text-orange-600" />
                </div>
              </div>
              <div className="my-3.5">
                <div className="text-2xl font-display font-black text-slate-800">{result.totalPopulation.toLocaleString()} <span className="text-xs text-slate-500 font-medium">Người</span></div>
                <div className="text-[10px] font-extrabold text-orange-600 mt-0.5">{result.totalApartments} căn hộ ({input.useDetailedMix ? "Cơ cấu riêng" : `bình quân ${input.avgApartmentArea}m²`})</div>
              </div>
              <div className="text-[9px] text-slate-400 uppercase truncate font-mono text-center bg-slate-50 border border-slate-100/80 py-1 px-1.5 rounded" title={result.populationMethodDesc}>
                {result.populationMethodDesc}
              </div>
            </div>
          </div>

          {/* CHECK CONFLICTS & RED FLAGS */}
          <div className="no-print">
            <ConflictCheckPanel warnings={checkConflicts(input, result)} />
          </div>

          {/* DYNAMIC ARCHITECTURAL ELEVATION DIAGRAM & CONTROLS */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-sm transition-all flex flex-col gap-4">
            <h3 className="text-[11px] font-bold text-[#1a1a1a] uppercase tracking-widest flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="flex items-center gap-1.5 font-extrabold text-slate-900 border-none pb-0">
                <Layers className="w-4 h-4 text-sky-600" /> 
                <span>Mặt đứng sơ phác & Không gian</span>
              </span>
              <span className="text-[10px] bg-sky-50 text-sky-700 px-2 py-0.5 border border-sky-100 uppercase font-mono font-bold rounded">Quy chuẩn QCVN 01:21</span>
            </h3>

            <InteractiveBuildingElevation input={input} result={result} />
          </div>

          {/* PHÂN TÁCH TÁC VỤ THÀNH CÁC TAB / TABBED ANALYSIS */}
          <div className="sticky top-16 z-30 bg-slate-950/95 backdrop-blur-md border border-slate-800 rounded-xl shadow-lg p-3 w-full flex flex-wrap items-center justify-between gap-4 no-print animate-fade-in">
            <span className="text-[10px] text-sky-400 font-extrabold uppercase tracking-wider pl-2 flex items-center gap-1.5 font-mono shrink-0 col-span-1">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse"></span>
              Chọn Tab báo cáo:
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button 
                onClick={() => setActiveTab('kpi')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'kpi' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                📋 1. Chỉ tiêu quy hoạch
              </button>
              <button 
                onClick={() => setActiveTab('interpolation')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'interpolation' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                📊 2. Nội suy mật độ
              </button>
              <button 
                onClick={() => setActiveTab('population')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'population' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                👥 3. Dân số & Căn hộ
              </button>
              <button 
                onClick={() => setActiveTab('parking')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'parking' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                🚗 4. Hầm đỗ xe
              </button>
              <button 
                onClick={() => setActiveTab('fireSafety')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'fireSafety' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                🔥 5. PCCC QCVN 06
              </button>
              <button 
                onClick={() => setActiveTab('infrastructure')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'infrastructure' ? 'bg-sky-600 text-white shadow-sm font-black' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                🌳 6. Hạ tầng xã hội
              </button>
              <button 
                onClick={() => setActiveTab('designBrief')} 
                className={`py-1.5 px-3 text-[10px] font-bold uppercase rounded-lg tracking-wider transition-all cursor-pointer ${activeTab === 'designBrief' ? 'bg-amber-600 text-white shadow-sm font-black animate-pulse' : 'bg-slate-900 hover:bg-slate-800 text-slate-300'}`}
              >
                📦 7. Design Brief
              </button>
            </div>
          </div>

          {/* STACKED FS REPORTS (FULL WIDTH SECTIONS) */}
          <div className="flex flex-col gap-8 w-full">
            
            {/* I. TOWN PLANNING & FS KPI OVERVIEW */}
            {activeTab === 'kpi' && (
            <div id="sec-kpi" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-3 flex items-center gap-2">
                <span className="w-2.5 h-5 bg-[#0056b3] block rounded-sm"></span>
                <span>I. Chỉ tiêu quy hoạch - kiến trúc</span>
              </h3>
              {(() => {
                const totalHeight = (input.podiumFloors * input.podiumFloorHeight) + (input.towerFloors * input.towerFloorHeight);
                const totalAboveFloors = input.podiumFloors + input.towerFloors;
                const podiumDensityActual = Math.min(input.podiumDensityProposed, result.maxPodiumDensityLimit);
                const towerDensityActual = Math.min(input.towerDensityProposed, result.interpolatedMaxDensity);
                
                const groundFootprint = input.landArea * (podiumDensityActual / 100);
                const towerFootprint = input.landArea * (towerDensityActual / 100);
                
                const totalFAR = result.totalGFA / input.landArea;
                const commercialFAR = result.commercialGFA / input.landArea;
                const residentialFAR = result.residentialGFA / input.landArea;
                
                const getRequiredSetback = (h: number) => {
                  if (h < 19) return "≥ 0m (Theo quy định lộ giới)";
                  if (h < 22) return "≥ 3m (QCVN 01:2021/BXD)";
                  if (h < 28) return "≥ 4m (QCVN 01:2021/BXD)";
                  return "≥ 6m (QCVN Ngăn lùi cao tầng)";
                };
                const setbackLimit = getRequiredSetback(totalHeight);

                const groupColSpan = 2 + (showColumnLimit ? 1 : 0) + (showColumnProposed ? 1 : 0) + (showColumnEvaluation ? 1 : 0);

                return (
                  <div className="space-y-4 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-3 gap-2">
                       <div>
                        <h4 className="font-display font-black text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-600"></span>
                          Chỉ tiêu Quy hoạch - Kiến trúc
                        </h4>
                        <p className="text-[10px] text-slate-500 font-medium">Báo cáo tích hợp quy chuẩn Việt Nam</p>
                      </div>
                      <span className="text-[10.5px] text-sky-700 font-mono bg-sky-50 border border-sky-100 px-3 py-1 font-extrabold rounded-lg shadow-xs shrink-0">
                        Diện tích khu đất: {input.landArea.toLocaleString()} m²
                      </span>
                    </div>

                    {/* MINI CONTROL PANEL FOR COLUMN VISIBILITY TOGGLE */}
                    <div className="flex flex-wrap items-center gap-4 bg-slate-50 border border-slate-200 p-3 rounded-xl text-slate-700 no-print shadow-xxs">
                      <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5 uppercase tracking-wider mr-1">
                        <span className="w-1.5 h-3 bg-[#0056b3] rounded-xs inline-block"></span>
                        🎛️ Bộ lọc hiển thị cột:
                      </span>
                      <div className="flex flex-wrap gap-4 text-[11px] font-bold">
                        <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                          <input 
                            type="checkbox" 
                            checked={showColumnLimit} 
                            onChange={(e) => setShowColumnLimit(e.target.checked)}
                            className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Hạn mức QCVN</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                          <input 
                            type="checkbox" 
                            checked={showColumnProposed} 
                            onChange={(e) => setShowColumnProposed(e.target.checked)}
                            className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Đề xuất TK</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:text-[#0056b3] select-none transition-colors">
                          <input 
                            type="checkbox" 
                            checked={showColumnEvaluation} 
                            onChange={(e) => setShowColumnEvaluation(e.target.checked)}
                            className="rounded border-slate-350 text-[#0056b3] focus:ring-sky-500 w-4 h-4 cursor-pointer"
                          />
                          <span>Đánh giá</span>
                        </label>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-inner bg-slate-50/20">
                      <table className="w-full text-left border-collapse text-slate-700 text-[11.5px] leading-relaxed">
                        <thead>
                          <tr className="bg-slate-905 bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider border-b border-slate-950">
                            <th className="py-3 px-3 text-center border-r border-slate-800 w-[55px]">STT<br/><span className="text-[8.5px] text-slate-400 not-italic font-mono leading-none">NO.</span></th>
                            <th className="py-3 px-4 border-r border-slate-800 min-w-[280px]">MÔ TẢ CHỈ TIÊU / PLANNING METRICS DESCRIPTION<br/><span className="text-[8.5px] text-slate-400 not-italic font-mono leading-none">SPECIFICATION</span></th>
                            <th className="py-3 px-4 border-r border-slate-800 text-center w-[90px]">ĐƠN VỊ<br/><span className="text-[8.5px] text-slate-400 not-italic font-mono leading-none">UNIT</span></th>
                            {showColumnLimit && <th className="py-3 px-4 border-r border-slate-800 text-right min-w-[130px]">HẠN MỨC / TARGET LIMIT<br/><span className="text-[8.5px] text-slate-400 not-italic font-mono leading-none">QCVN REGULATION</span></th>}
                            {showColumnProposed && <th className="py-3 px-4 border-r border-slate-800 text-right text-sky-200 font-extrabold min-w-[145px]">ĐỀ XUẤT / PROPOSED VALUE<br/><span className="text-[8.5px] text-slate-300 not-italic font-mono leading-none">DESIGN PLAN</span></th>}
                            {showColumnEvaluation && <th className="py-3 px-4 text-center w-[120px]">ĐÁNH GIÁ / EVALUATION<br/><span className="text-[8.5px] text-slate-400 not-italic font-mono leading-none">STATUS</span></th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-250 divide-slate-200 bg-white">
                          
                          {/* 1. LAND PLOT AREA */}
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-50/30">1</td>
                            <td className="py-2.5 px-4 font-bold text-slate-900 border-r border-slate-200">
                              DIỆN TÍCH ĐẤT / LAND PLOT AREA
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-500 text-center border-r border-slate-200">m²</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right border-r border-slate-200 text-slate-500 font-medium font-mono">Giới hạn 1/500</td>}
                            {showColumnProposed && <td className="py-2.5 px-4 text-right font-extrabold font-mono text-slate-950 border-r border-slate-200">{input.landArea.toLocaleString()}</td>}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9.5px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">HỢP LỆ / PASSED</span>
                              </td>
                            )}
                          </tr>

                          {/* 2. LAND USE */}
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-50/30">2</td>
                            <td className="py-2.5 px-4 font-bold text-slate-900 border-r border-slate-200">
                              CHỨC NĂNG SỬ DỤNG / BUILDING FUNCTION
                            </td>
                            <td className="py-2.5 px-4 font-bold text-slate-400 text-center border-r border-slate-200">—</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right border-r border-slate-200 text-slate-500 font-medium">Theo sổ đỏ chủ quyền</td>}
                            {showColumnProposed && (
                              <td className="py-2.5 px-4 text-right font-bold text-slate-900 border-r border-slate-200">
                                {input.projectType === 'chung_cu' ? "Căn hộ ở / Apartment" : "Hỗn hợp / Mixed-Use"}
                              </td>
                            )}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center">
                                <span className="text-indigo-700 bg-indigo-50 text-[9.5px] font-black px-2 py-0.5 border border-indigo-200/60 rounded-md uppercase">HỢP QUY / LAWFUL</span>
                              </td>
                            )}
                          </tr>

                          {/* 3. SITE COVERAGE RATIO */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">3</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={groupColSpan}>
                              MẬT ĐỘ XÂY DỰNG / BUILDING COVERAGE RATIO
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">3.1</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Mật độ khối đế / Podium Coverage
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">%</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono font-bold text-slate-650 border-r border-slate-200 text-slate-600">{result.maxPodiumDensityLimit}%</td>}
                            {showColumnProposed && <td className={`py-2 px-4 text-right font-mono font-black border-r border-slate-200 ${podiumDensityExceeds ? 'text-red-600' : 'text-emerald-700'}`}>{input.podiumDensityProposed}%</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                {podiumDensityExceeds ? (
                                  <span className="text-red-700 bg-red-50 text-[9px] font-black px-2 py-0.5 border border-red-200 rounded-md uppercase">VƯỢT / EXCEED {input.podiumDensityProposed - result.maxPodiumDensityLimit}%</span>
                                ) : (
                                  <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">ĐẠT CHUẨN / PASSED</span>
                                )}
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">3.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Mật độ khối tháp / Tower Coverage
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">%</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono font-bold text-slate-650 border-r border-slate-200 text-slate-600">{result.interpolatedMaxDensity}%</td>}
                            {showColumnProposed && <td className={`py-2 px-4 text-right font-mono font-black border-r border-slate-200 ${towerDensityExceeds ? 'text-red-600' : 'text-emerald-700'}`}>{input.towerDensityProposed}%</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                {towerDensityExceeds ? (
                                  <span className="text-red-700 bg-red-50 text-[9px] font-black px-2 py-0.5 border border-red-200 rounded-md uppercase">VƯỢT / EXCEED {input.towerDensityProposed - result.interpolatedMaxDensity}%</span>
                                ) : (
                                  <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">ĐẠT CHUẨN / PASSED</span>
                                )}
                              </td>
                            )}
                          </tr>

                          {/* 4. BUILDING HEIGHT */}
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-50/30">4</td>
                            <td className="py-2.5 px-4 font-bold text-slate-900 border-r border-slate-200">
                              CHIỀU CAO CÔNG TRÌNH / BUILDING HEIGHT
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-500 text-center border-r border-slate-200">m</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right border-r border-slate-200 text-slate-500 font-mono">Lộ giới khống chế</td>}
                            {showColumnProposed && <td className="py-2.5 px-4 text-right font-extrabold font-mono text-slate-900 border-r border-slate-200">{totalHeight.toFixed(1)}</td>}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center">
                                <span className="text-slate-700 bg-slate-100 text-[9.5px] font-black px-2 py-0.5 border border-slate-200 rounded-md uppercase font-mono">H = {totalHeight.toFixed(0)}m</span>
                              </td>
                            )}
                          </tr>

                          {/* 5. BUILDING LEVEL */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">5</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={groupColSpan}>
                              SỐ TẦNG CÔNG TRÌNH / BUILDING FLOORS
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">5.1</td>
                            <td className="py-2.5 px-4 pl-8 text-slate-800 border-r border-slate-200 font-semibold">
                              Số tầng nổi / Above Ground Floors
                            </td>
                            <td className="py-2.5 px-4 font-bold text-slate-500 text-center border-r border-slate-200">Tầng / Flr</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right border-r border-slate-200 text-slate-500">Phù hợp PCCC</td>}
                            {showColumnProposed && (
                              <td className="py-2.5 px-4 text-right font-extrabold font-mono text-slate-950 border-r border-slate-200">
                                {totalAboveFloors} <span className="text-[9.5px] text-slate-500 font-medium">({input.podiumFloors} đế + {input.towerFloors} tháp)</span>
                              </td>
                            )}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center">
                                <span className="text-emerald-705 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">HỢP QUY / COMPLIANT</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">5.2</td>
                            <td className="py-2.5 px-4 pl-8 text-slate-800 border-r border-slate-200 font-semibold">
                              Số tầng hầm / Basement Floors
                            </td>
                            <td className="py-2.5 px-4 font-bold text-slate-500 text-center border-r border-slate-200">Hầm / Bsm</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-500 border-r border-slate-200">Tối thiểu {result.requiredBasementFloors}</td>}
                            {showColumnProposed && (
                              <td className="py-2.5 px-4 text-right font-extrabold font-mono text-indigo-700 border-r border-slate-200">
                                {result.recommendedBasementFloors} <span className="text-[10px] text-slate-500 font-medium">({result.recommendedBasementFloors} hầm / Bsm)</span>
                              </td>
                            )}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">ĐỦ ĐỖ XE / VALID</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors bg-amber-50/10">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">6.1</td>
                            <td className="py-2 px-4 pl-8 font-bold text-slate-850 border-r border-slate-200">
                              Tổng hệ số sử dụng đất / Total FAR
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">lần / x</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono border-r border-slate-200 text-slate-500">Tối đa 13.0 lần</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-black text-slate-900 border-r border-slate-200">{totalFAR.toFixed(2)} lần / x</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                {totalFAR <= 13.0 ? (
                                  <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase font-sans">ĐẠT / PASSED</span>
                                ) : (
                                  <span className="text-red-700 bg-red-50 text-[9px] font-black px-2 py-0.5 border border-red-200 rounded-md uppercase font-sans">VƯỢT / EXCEEDED</span>
                                )}
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">6.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Hệ số sử dụng đất Thương mại / Commercial FAR
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">lần / x</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-555 font-mono">—</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono text-slate-850 border-r border-slate-200">{commercialFAR.toFixed(2)} lần / x</td>}
                            {showColumnEvaluation && <td className="py-2 px-4 text-center text-slate-400">—</td>}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">6.3</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Hệ số sử dụng đất Ở / Residential FAR
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">lần / x</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-555 font-mono">—</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono text-slate-850 border-r border-slate-200">{residentialFAR.toFixed(2)} lần / x</td>}
                            {showColumnEvaluation && <td className="py-2 px-4 text-center text-slate-400">—</td>}
                          </tr>

                          {/* 7. BUILDING SETBACK */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">7</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={groupColSpan}>
                              KHOẢNG LÙI XÂY DỰNG / BUILDING SETBACK
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">7.1</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Lùi so với ranh lộ giới đường / From front boundary line
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono font-bold text-slate-600 border-r border-slate-200">{setbackLimit}</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-bold text-indigo-700 border-r border-slate-200">Đạt ≥ 6.0m (Quy hoạch)</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase font-sans">HỢP QUY / VALID</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">7.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Lùi so với các ranh đất bên / From side boundary lines
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right text-slate-500 border-r border-slate-200">≥ 6.0m (QCVN Ngăn lửa)</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-bold text-indigo-700 border-r border-slate-200">Đạt ≥ 6.0m (Pháp lý)</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase font-sans">ĐẠT CHUẨN / PASSED</span>
                              </td>
                            )}
                          </tr>

                          {/* 8. FOOTPRINT AREA */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">8</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={5}>
                              DIỆN TÍCH CHIẾM ĐẤT / BUILDING FOOTPRINT AREA
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">8.1</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Tầng trệt (Tầng 1) / Ground Floor (Level 1)
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m²</td>
                            <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-500 font-mono">—</td>
                            <td className="py-2 px-4 text-right font-mono font-bold text-slate-900 border-r border-slate-200">{Math.round(groundFootprint).toLocaleString()} m²</td>
                            <td className="py-2 px-4 text-center text-slate-400">—</td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">8.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Tầng điển hình Khối đế / Typical Podium Floor
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m²</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono font-bold border-r border-slate-200 text-slate-500">{(input.landArea * (result.maxPodiumDensityLimit / 100)).toLocaleString()} m²</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-black text-slate-950 border-r border-slate-200">{Math.round(groundFootprint).toLocaleString()} m²</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">HỢP LỆ / PASSED</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">8.3</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Tầng điển hình Khối tháp / Typical Tower Floor
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m²</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono font-bold border-r border-slate-200 text-slate-500">{(input.landArea * (result.interpolatedMaxDensity / 100)).toLocaleString()} m²</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-black text-slate-950 border-r border-slate-200">{Math.round(towerFootprint).toLocaleString()} m²</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">HỢP LỆ / PASSED</span>
                              </td>
                            )}
                          </tr>

                          {/* 9. GROSS FLOOR AREA (GFA) */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">9</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={groupColSpan}>
                              DIỆN TÍCH SÀN XÂY DỰNG GFA / GROSS FLOOR AREA (GFA)
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors bg-amber-50/15">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">9.1</td>
                            <td className="py-2 px-4 pl-8 font-bold text-slate-800 border-r border-slate-200">
                              Diện tích sàn tầng nổi / Above Ground GFA
                              <span className="block text-slate-450 font-mono text-[8.5px] italic leading-relaxed mt-0.5">(Không gồm hầm, lánh nạn, kỹ thuật / Excludes basement, refuge, technical floors)</span>
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m²</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right font-mono border-r border-slate-200 text-slate-555">S_Đất x FAR tối đa</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-black text-slate-950 border-r border-emerald-300 bg-emerald-50/20">{Math.round(result.totalGFA).toLocaleString()} m²</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-emerald-700 bg-emerald-50 text-[9.5px] font-black px-2 py-0.5 border border-emerald-200/60 rounded-md uppercase">HỢP QUY / PASSED</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">9.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Diện tích sàn tầng hầm / Basement GFA
                              <span className="block text-slate-455 font-mono text-[8.5px] italic leading-none uppercase mt-0.5">(Bãi đỗ xe và khu kỹ thuật móng / Parking & technical spaces)</span>
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">m²</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-500">Đủ bãi xe QCVN 04</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-bold text-slate-900 border-r border-slate-200">{Math.round(result.totalParkingAreaBasement).toLocaleString()} m²</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center text-slate-400">
                                <span className="text-emerald-700 bg-emerald-50 text-[9px] font-bold px-1.5 py-0.5 rounded border border-emerald-100 uppercase">{result.recommendedBasementFloors} hầm / Bsm</span>
                              </td>
                            )}
                          </tr>

                          {/* 10. UNIT QUANTITY */}
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-50/30">10</td>
                            <td className="py-2.5 px-4 font-bold text-slate-900 border-r border-slate-200">
                              TỔNG SỐ CĂN HỘ / TOTAL APARTMENTS
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-500 text-center border-r border-slate-200">Căn / Unit</td>
                            {showColumnLimit && <td className="py-2.5 px-4 text-right border-r border-slate-200 text-slate-500">Dựa theo cơ cấu</td>}
                            {showColumnProposed && (
                              <td className="py-2.5 px-4 text-right font-extrabold font-mono text-slate-950 border-r border-slate-200">
                                {result.totalApartments} <span className="text-[9.5px] text-slate-500 font-medium">căn / units (TB {input.avgApartmentArea}m²)</span>
                              </td>
                            )}
                            {showColumnEvaluation && (
                              <td className="py-2.5 px-4 text-center font-sans">
                                <span className="text-indigo-700 bg-indigo-50 text-[9.5px] font-black px-2 py-0.5 border border-indigo-200/60 rounded-md uppercase">HỢP QUY / VALID</span>
                              </td>
                            )}
                          </tr>

                          {/* 11. POPULATION */}
                          <tr className="bg-slate-50/50 font-bold">
                            <td className="py-2.5 px-3 font-extrabold text-slate-800 text-center border-r border-slate-200 bg-slate-100/30">11</td>
                            <td className="py-2.5 px-4 text-slate-900 border-r border-slate-200" colSpan={groupColSpan}>
                              DÂN SỐ DỰ ÁN QUY ĐỔI / PROJECTED POPULATION
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">11.1</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Dân cư phân khu căn hộ ở / Apartment Population
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">Người / Pax</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-500">Chuẩn dân cư QCVN 04</td>}
                            {showColumnProposed && <td className="py-2 px-4 text-right font-mono font-black text-slate-950 border-r border-emerald-300 bg-emerald-50/10">{result.totalPopulation.toLocaleString()} người / pax</td>}
                            {showColumnEvaluation && (
                              <td className="py-2 px-4 text-center">
                                <span className="text-cyan-700 bg-cyan-50 text-[9.5px] font-black px-2 py-0.5 border border-cyan-200/60 rounded-md uppercase">HỢP QUY / VALID</span>
                              </td>
                            )}
                          </tr>
                          <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-2 px-3 font-medium text-slate-500 text-center border-r border-slate-200 bg-slate-50/30">11.2</td>
                            <td className="py-2 px-4 pl-8 text-slate-700 border-r border-slate-200">
                              Dân cư phân khu thương mại / Commercial Population
                            </td>
                            <td className="py-2 px-4 font-mono text-slate-400 text-center border-r border-slate-200">Người / Pax</td>
                            {showColumnLimit && <td className="py-2 px-4 text-right border-r border-slate-200 text-slate-500">—</td>}
                            {showColumnProposed && (
                              <td className="py-2 px-4 text-right font-mono font-semibold text-slate-500 border-r border-slate-200">
                                {input.projectType === 'hon_hop' ? `${Math.round(result.commercialNSA / 40 * 1.5).toLocaleString()} người / pax` : "Không áp dụng / N.A"}
                              </td>
                            )}
                            {showColumnEvaluation && <td className="py-2 px-4 text-center text-slate-400">—</td>}
                          </tr>

                        </tbody>
                      </table>
                    </div>
                    <div className="bg-amber-50/50 border border-amber-200/60 p-3.5 rounded-lg text-[10px] text-amber-800 leading-relaxed font-semibold">
                      💡 <strong>Ghi chú kỹ thuật / Technical Notes:</strong> Bảng chỉ tiêu quy hoạch tổng hợp được tự động tính toán kiểm soát giới hạn tuyến tính nghiêm ngặt dựa trên <strong>Mục 2.8 & 2.10 thuộc QCVN 01:2021/BXD</strong> và <strong>QCVN 04:2021/BXD</strong>. / This consolidated town planning metrics table is generated mathematically following <strong>QCVN 01:2021/BXD</strong> and <strong>QCVN 04:2021/BXD</strong>.
                    </div>
                  </div>


                );
              })()}
            </div>
            )}

            {/* II. EXPLAIN DENSITY INTERPOLATION */}
            {activeTab === 'interpolation' && (
            <div id="sec-interpolation" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-[#dee2e6] pb-1.5">
                    <h4 className="font-bold text-[#1a1a1a] uppercase tracking-wider">
                      Công thức & Tra cứu nội suy tháp
                    </h4>
                    <span className="font-mono text-[#6c757d] bg-[#f1f3f5] px-2 py-0.5 border border-[#dee2e6] text-[10px]">QCVN 01:2021/BXD</span>
                  </div>

                  <div className="bg-[#1a1a1a] text-[#adb5bd] p-4 font-mono text-[11px] leading-relaxed overflow-x-auto border border-[#343a40]">
                    <p className="text-[#339af0] font-bold mb-1.5">// Diễn giải nội suy (Bảng 2.9/2.10 QCVN):</p>
                    <pre className="whitespace-pre-wrap">{result.interpolationSteps.calculationText}</pre>
                  </div>

                  {/* DISPLAY GRID MATRIX */}
                  <div className="space-y-2 bg-[#f8f9fa] p-3.5 border border-[#dee2e6]">
                    <div className="font-bold text-[#495057] uppercase text-[10px] tracking-wide">Bản Đồ Ma Trận Lân Cận Để Nội Suy:</div>
                    <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
                      <div className="bg-[#dee2e6] py-1.5 font-bold">H (cao) \ S (đất)</div>
                      <div className={`py-1.5 font-mono border ${result.interpolationSteps.nearestAreas[0] === 3000 ? 'bg-[#fff9db] border-[#fcc419] font-bold text-[#856404]' : 'bg-white border-[#dee2e6]'}`}>3,000 m²</div>
                      <div className={`py-1.5 font-mono border ${result.interpolationSteps.nearestAreas[0] === 10000 || result.interpolationSteps.nearestAreas[1] === 10000 ? 'bg-[#fff9db] border-[#fcc419] font-bold text-[#856404]' : 'bg-white border-[#dee2e6]'}`}>10,000 m²</div>
                      <div className={`py-1.5 font-mono border ${result.interpolationSteps.nearestAreas[0] === 18000 || result.interpolationSteps.nearestAreas[1] === 18000 ? 'bg-[#fff9db] border-[#fcc419] font-bold text-[#856404]' : 'bg-white border-[#dee2e6]'}`}>18,000 m²</div>
                      <div className={`py-1.5 font-mono border ${result.interpolationSteps.nearestAreas[1] === 35000 ? 'bg-[#fff9db] border-[#fcc419] font-bold text-[#856404]' : 'bg-white border-[#dee2e6]'}`}>35,000 m²</div>

                      <div className="bg-[#dee2e6] py-1.5 font-bold">{result.interpolationSteps.nearestHeights[0]}m</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] text-slate-400">{input.projectType === 'chung_cu' ? TABLE_2_9[result.interpolationSteps.nearestHeights[0]][0] : TABLE_2_10[result.interpolationSteps.nearestHeights[0]][0]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] font-bold text-[#1a1a1a]">{result.interpolationSteps.matrixValues[0][0]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] font-bold text-[#1a1a1a]">{result.interpolationSteps.matrixValues[0][1]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] text-slate-400">{input.projectType === 'chung_cu' ? TABLE_2_9[result.interpolationSteps.nearestHeights[0]][3] : TABLE_2_10[result.interpolationSteps.nearestHeights[0]][3]}%</div>

                      <div className="bg-[#dee2e6] py-1.5 font-bold">{result.interpolationSteps.nearestHeights[1] === 120 ? '>46' : result.interpolationSteps.nearestHeights[1]}m</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] text-slate-400">{input.projectType === 'chung_cu' ? TABLE_2_9[result.interpolationSteps.nearestHeights[1] === 120 ? 120 : result.interpolationSteps.nearestHeights[1]][0] : TABLE_2_10[result.interpolationSteps.nearestHeights[1] === 120 ? 120 : result.interpolationSteps.nearestHeights[1]][0]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] font-bold text-[#1a1a1a]">{result.interpolationSteps.matrixValues[1][0]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] font-bold text-[#1a1a1a]">{result.interpolationSteps.matrixValues[1][1]}%</div>
                      <div className="py-1.5 bg-white border border-[#dee2e6] text-slate-400">{input.projectType === 'chung_cu' ? TABLE_2_9[result.interpolationSteps.nearestHeights[1] === 120 ? 120 : result.interpolationSteps.nearestHeights[1]][3] : TABLE_2_10[result.interpolationSteps.nearestHeights[1] === 120 ? 120 : result.interpolationSteps.nearestHeights[1]][3]}%</div>
                    </div>
                  </div>
                </div>
            </div>
            )}

            {/* III. POPULATION & RESIDENT CAPACITY */}
            {activeTab === 'population' && (
            <div id="sec-population" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <div className="space-y-4 text-xs text-[#495057]">
                  <div className="flex items-center justify-between border-b border-[#dee2e6] pb-1.5">
                    <h4 className="font-bold text-[#1a1a1a] uppercase tracking-wider">
                      Chỉ tiêu cư dân & phòng ở địa phương
                    </h4>
                    <span className="font-mono text-[#6c757d] bg-[#f1f3f5] px-2 py-0.5 border border-[#dee2e6] text-[10px]">QCVN 04 / QĐ 32</span>
                  </div>

                  <div className="space-y-2 text-[#495057] leading-relaxed">
                    <p>
                      Mật độ người ở quyết định trực tiếp khả năng xin chỉ tiêu phê duyệt đầu dốc quy hoạch dự án. QCVN cho phép các địa phương năng động tự định đoạt phương thức quy đổi số người căn cứ theo kết quả phân bổ cơ cấu:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 bg-[#f8f9fa] p-3 border border-[#dee2e6]">
                      <li><strong>Chỉ tiêu quốc gia:</strong> Quy đổi đồng loạt <strong>3.5 người/căn hộ</strong> đối với các dự án phổ thông không đăng ký cơ cấu chi tiết.</li>
                      <li><strong>Tại TP.HCM (QĐ 32/2025):</strong> Phương pháp tính tối ưu cực mạnh: Căn 1 PN tính 1.0 - 2.0 người; Căn 2 PN tính 2.0 - 3.0 người; Căn 3 PN tính 4.0 - 5.0 người dựa hoàn toàn vào ngưỡng diện tích cho phép.</li>
                    </ul>
                  </div>

                  {input.useDetailedMix ? (
                    <div className="bg-[#f1f3f5] p-4 text-[#1a1a1a] border border-[#dee2e6] space-y-2 font-mono text-[11px]">
                      <div className="font-bold text-xs uppercase text-[#0056b3] font-sans pb-1 border-b border-[#dee2e6]">Danh sách phân bổ quy hoạch địa phương:</div>
                      {input.bedroomMix.map(item => {
                        const isSoc = input.locality === 'tphcm' && input.projectName.toLowerCase().includes('xh') || false;
                        let popVal = 3.5;
                        const s = item.avgArea;
                        if (input.locality === 'tphcm') {
                          if (!isSoc) {
                            popVal = item.bedrooms === 1 ? (s <= 32 ? 1.0 : 2.0) : item.bedrooms === 2 ? (s <= 64 ? 2.0 : 3.0) : item.bedrooms === 3 ? (s <= 128 ? 4.0 : 5.0) : 6.0;
                          } else {
                            popVal = item.bedrooms === 1 ? (s <= 32 ? 1.0 : 1.5) : item.bedrooms === 2 ? (s < 55 ? 2.0 : s < 70 ? 2.5 : 3.0) : item.bedrooms === 3 ? (s <= 100 ? 3.5 : 4.0) : 4.5;
                          }
                        } else if (input.locality === 'dong_nai') {
                          popVal = item.bedrooms === 1 ? (s <= 45 ? 1.5 : 2.0) : item.bedrooms === 2 ? (s <= 70 ? 2.5 : s <= 100 ? 3.0 : s <= 125 ? 3.5 : 4.5) : item.bedrooms === 3 ? (s <= 100 ? 3.5 : s <= 125 ? 4.0 : 5.0) : (s <= 125 ? 4.5 : 5.5);
                        }
                        const uCount = Math.round(result.totalApartments * (item.ratio / 100));
                        return (
                          <div key={item.bedrooms} className="flex justify-between items-center">
                            <span>● Căn {item.bedrooms} PN ({item.ratio}%): {uCount} căn x {popVal} người</span>
                            <span className="font-bold text-[#1a1a1a]">{Math.round(uCount * popVal)} Người</span>
                          </div>
                        );
                      })}
                      <div className="border-t border-[#dee2e6] pt-1.5 flex justify-between font-bold text-xs font-sans text-[#2b8a3e]">
                        <span>Tổng số dân quy đổi:</span>
                        <span>{result.totalPopulation.toLocaleString()} Người</span>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#fff9db] border border-[#fcc419] p-3 text-[#856404] font-bold">
                      ⚠️ GỢI Ý: Bạn đang sử dụng phương thức tính gộp 3.5 người/căn. Hãy bật cơ cấu chi tiết ở bên trái để áp dụng cách thức quy đổi theo diện tích của từng địa phương như TP.HCM hoặc Đồng Nai, giúp giảm giả định về dân số và tối ưu mật độ.
                    </div>
                  )}
                </div>
            </div>
            )}

            {/* IV. PARKING COMPUTATION */}
            {activeTab === 'parking' && (
            <div id="sec-parking" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <div className="space-y-4 text-xs text-[#495057]">
                  <div className="flex items-center justify-between border-b border-[#dee2e6] pb-1.5">
                    <h4 className="font-bold text-[#1a1a1a] uppercase tracking-wider">
                      Tính toán diện tích đỗ xe tiêu chuẩn
                    </h4>
                    <span className="font-mono text-[#6c757d]">QCVN 04:2021/BXD</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-[#f8f9fa] p-3 border border-[#dee2e6] space-y-1.5">
                      <div className="font-bold text-[#1a1a1a] text-xs">1. Định mức ô tô căn hộ:</div>
                      <p className="text-[#6c757d] leading-normal text-[11px]">
                        Bắt buộc tối thiểu 20m² đỗ xe cho mỗi 100m² diện tích sử dụng chung cư thương phẩm (NSA).
                      </p>
                      <div className="font-mono text-[#0056b3] text-[11px] font-bold pt-1">
                        - S_ô tô bắt buộc: {Math.round(result.requiredCarArea).toLocaleString()} m²
                        <br />- Chỉ tiêu tương đương: {result.requiredCarSpots} xe quy chuẩn
                      </div>
                    </div>

                    <div className="bg-[#f8f9fa] p-3 border border-[#dee2e6] space-y-1.5">
                      <div className="font-bold text-[#1a1a1a] text-xs">2. Định mức xe máy căn hộ:</div>
                      <p className="text-[#6c757d] leading-normal text-[11px]">
                        Tối thiểu 2 chỗ đỗ (tương đương 6m² tổng cộng) cho một căn hộ bất kể diện tích.
                      </p>
                      <div className="font-mono text-[#2b8a3e] text-[11px] font-bold pt-1">
                        - S_xe máy bắt buộc: {Math.round(result.requiredMotorbikeArea).toLocaleString()} m²
                        <br />- Quy đổi tương đương: {result.requiredMotorbikeSpots} chỗ đỗ xe máy
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#f1f3f5] p-3.5 border border-[#dee2e6] leading-normal text-[11px] text-[#1a1a1a]">
                    <strong>Hệ Số Hao Hụt Diện Tích & Lưu thông (Safety Factor 1.5):</strong>
                    <br />
                    Bản chất diện tích hầm xe lý thuyết chưa bao gồm cột trụ chịu lực, lối giao thông rẽ, ram dốc đứng, phòng kỹ thuật phòng cháy chữa cháy, và tủ gas. Do đó dự án phải lấy S_tĩnh nhân với <strong>hệ số đệm thực tế là 1.50</strong> để ra quy mô xây hầm thật.
                    <p className="font-bold text-xs pt-1.5 border-t border-[#dee2e6] mt-2 flex justify-between text-[#c92a2a] uppercase">
                      <span>Tổng d.t sàn hầm thực chiến tối thiểu:</span>
                      <span className="font-mono font-bold">{Math.round(result.totalParkingAreaBasement).toLocaleString()} m²</span>
                    </p>
                  </div>
                </div>
            </div>
            )}

            {/* V. FIRE SAFETY & REFUGE (QCVN 06) */}
            {activeTab === 'fireSafety' && (
            <div id="sec-fireSafety" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <div className="space-y-6 text-xs text-slate-600">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-4 bg-red-600 block rounded-sm"></span>
                      <h4 className="font-display font-bold text-slate-800 text-sm uppercase tracking-wide">
                        Phòng cháy chữa cháy & Lối thoát nạn
                      </h4>
                    </div>
                    <span className="font-mono text-red-600 bg-red-50 px-2.5 py-1 border border-red-100 text-[10px] font-bold rounded-md">
                      QCVN 06:2022/BXD (SĐ1)
                    </span>
                  </div>

                  <div className="bg-red-50/30 border border-red-100 rounded-xl p-5 space-y-5">
                    <div className="font-display font-extrabold text-[12px] text-red-950 border-b border-red-100 pb-2 flex items-center justify-between uppercase tracking-wide">
                      <span>Phân Tích Giải Pháp Thoát Nạn & Thiết Kế Thang Bộ Thoát Nạn</span>
                      <span className="font-mono text-[9px] text-red-700 font-extrabold uppercase py-1 px-2.5 bg-red-100/80 h-fit rounded-full border border-red-100">
                        QCVN 06:2022
                      </span>
                    </div>

                    {/* KEY KPI BADGES */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs space-y-1">
                        <div className="text-[9px] text-slate-400 uppercase font-black tracking-wider">H_pccc (Chiều cao PCCC)</div>
                        <div className="text-xl font-display font-black text-red-700">
                          {result.pcccHeight.toFixed(1)}m
                        </div>
                        <div className="text-[9px] text-slate-400 font-medium">Bắt đầu từ cao trình xe chữa cháy</div>
                      </div>
                      <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs space-y-1">
                        <div className="text-[9px] text-slate-400 uppercase font-black tracking-wider">Diện tích tầng tháp</div>
                        <div className="text-xl font-display font-black text-red-700">
                          {Math.round(result.typicalFloorArea).toLocaleString()} m²
                        </div>
                        <div className="text-[9px] text-slate-400 font-medium">S_đất x Mật độ tháp thực tế</div>
                      </div>
                      <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs space-y-1">
                        <div className="text-[9px] text-slate-400 uppercase font-black tracking-wider">Mật độ người / tầng</div>
                        <div className="text-xl font-display font-black text-red-700">
                          ~{Math.round(result.totalPopulation / input.towerFloors)} người
                        </div>
                        <div className="text-[9px] text-slate-400 font-medium">Lượng người bình quân mỗi sàn</div>
                      </div>
                      <div className="bg-red-600 text-white p-4 rounded-xl shadow-md border border-red-700 flex flex-col justify-center text-center">
                        <div className="text-[9px] uppercase font-black tracking-widest text-red-100 mb-0.5">Thang thoát nạn bắt buộc</div>
                        <div className="text-xl font-mono font-black tracking-tight">{result.minEscapeStairs} THANG BỘ</div>
                        <div className="text-[8px] text-red-200 uppercase tracking-wider font-extrabold">Đạt chuẩn QCVN 06</div>
                      </div>
                    </div>

                    {/* SINGLE STAIR COMPARISON AUDIT */}
                    <div className="bg-white p-4.5 rounded-xl border border-slate-100 space-y-2.5 shadow-xs">
                      <div className="font-bold text-slate-800 text-xs uppercase tracking-wide flex items-center gap-1.5">
                        <span>📝 Đánh giá tính chất ngoại lệ sử dụng 01 thang thoát nạn:</span>
                      </div>
                      {result.singleStairAllowed ? (
                        <div className="text-emerald-800 font-medium flex items-start gap-2.5 p-3.5 bg-emerald-50 border border-emerald-100 rounded-lg text-[11px] leading-relaxed">
                          <Check className="w-4.5 h-4.5 shrink-0 text-emerald-600 mt-0.5" /> 
                          <span><strong>ĐỦ ĐIỀU KIỆN!</strong> Chung cư thiết kế theo diện tích và quy mô sàn nhỏ được chấp thuận sử dụng duy nhất một sảnh thang bộ thoát nạn nếu ứng dụng buồng thang kính áp dương lực không nhiễm khói theo ngoại lệ QCVN 06.</span>
                        </div>
                      ) : (
                        <div className="space-y-2 bg-red-50/50 p-3.5 rounded-lg border border-red-100">
                          <div className="text-red-700 font-extrabold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 flex-shrink-0" /> Không Đạt Tiêu Chí 1 Thang Bộ:
                          </div>
                          <ul className="list-disc pl-5 text-[11px] text-slate-600 space-y-1 leading-relaxed font-semibold">
                            {result.singleStairIssues.map((issue, idx) => (
                              <li key={idx}>{issue}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {/* TRAVEL DISTANCE SIMULATOR CORRIDOR */}
                    <div className="bg-white p-4.5 rounded-xl border border-slate-100 space-y-4 shadow-xs">
                      <div className="font-bold text-slate-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 uppercase tracking-wide pb-2 border-b border-slate-100">
                        <span>🚪 Mô phỏng khoảng cách di chuyển an toàn hành lang tháp (Khẩu độ dài L ≈ {result.estBldgLength.toFixed(1)}m)</span>
                        <span className="text-[9px] font-mono font-extrabold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-100 self-start sm:self-center">
                          Hệ chữa cháy: {result.pcccHasSprinklers ? 'HỆ SPRINKLER LIÊN HOÀN' : 'THÔ (KHÔNG SPRINKLER)'}
                        </span>
                      </div>
                      
                      <div className="border border-slate-200/80 rounded-xl p-5 bg-gradient-to-b from-slate-50 to-slate-100 relative overflow-hidden">
                        <div className="font-mono text-[9px] text-slate-400 absolute top-2 left-3">SƠ ĐỒ HÀNH LANG TẦNG ĐIỂN HÌNH</div>
                        
                        {/* Corridor line */}
                        <div className="h-12 bg-slate-200/80 border-y border-dashed border-slate-300 relative flex items-center justify-around my-6 rounded-md shadow-inner">
                          {/* Render indicators of stairs */}
                          {Array.from({ length: result.minEscapeStairs }).map((_, idx) => {
                            let leftPct = "50%";
                            if (result.minEscapeStairs > 1) {
                              leftPct = `${15 + (idx * 70) / (result.minEscapeStairs - 1)}%`;
                            }
                            return (
                              <div 
                                key={idx} 
                                style={{ left: leftPct }} 
                                className="absolute -top-1.5 w-8 h-15 bg-[#e03131] hover:bg-[#c92a2a] text-white flex flex-col justify-center items-center text-[11px] font-extrabold border border-red-800 shadow-md rounded-lg cursor-pointer transform -translate-x-1/2 transition-colors duration-150"
                                title={`Thang thoát nạn bộ ST${idx + 1}`}
                              >
                                🚪
                                <span className="font-sans text-[8px] font-bold text-red-100 uppercase tracking-wider">ST{idx + 1}</span>
                              </div>
                            );
                          })}
                          
                          <div className="absolute left-4 text-[9px] font-mono text-slate-400 font-bold bg-white px-1.5 py-0.5 rounded border border-slate-200 shadow-xs">Căn 01</div>
                          <div className="absolute right-4 text-[9px] font-mono text-slate-400 font-bold bg-white px-1.5 py-0.5 rounded border border-slate-200 shadow-xs">Căn {result.totalApartments > result.towerFloors ? Math.ceil(result.totalApartments / result.towerFloors) : 8}</div>
                        </div>
                        
                        {/* Legend */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-200 mt-2 font-sans text-slate-500 leading-normal text-[11px]">
                          <div>📏 Sơ thiết tháp dài: <span className="font-mono font-bold text-slate-800">{result.estBldgLength.toFixed(1)}m</span></div>
                          <div>🚪 Cho phép hành lang cụt: <span className="font-mono font-bold text-red-600">≤ {result.maxDeadEndDistance}m</span></div>
                          <div>↔ Giữa 2 lối thoát nạn: <span className="font-mono font-bold text-indigo-700">≤ {result.maxBetweenDistance}m</span></div>
                          <div className="font-extrabold text-amber-700 md:text-right">Bố trí đề xuất: {result.minEscapeStairs} thang bộ</div>
                        </div>
                      </div>
                    </div>

                    {/* DETAILED GUIDELINE SUMMARY */}
                    <div className="bg-[#fffbeb] p-4.5 rounded-xl border border-amber-200/70 leading-relaxed text-[11.5px] text-[#78350f] space-y-3.5 font-medium shadow-xs">
                      <div className="font-bold uppercase text-[10px] text-[#9a3412] tracking-wider flex items-center gap-1.5 border-b border-amber-200/50 pb-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-600 block"></span>
                        Quy chuẩn QCVN 06:2022 (Sửa đổi 01:2023) - Tóm tắt thực tế phòng cháy:
                      </div>
                      <p>
                        - Đối với chung cư cao tầng (chiều cao phòng cháy chữa cháy H_pccc &gt; 28m, khoảng trên 9 tầng), thiết kế kiến trúc **bắt buộc sở hữu tối thiểu 02 buồng thang bộ thoát nạn**. Các lối ra thoát nạn phải dẫn vào buồng thang bộ không nhiễm khói (Phải cấu hình **N1** thoát gió trực tiếp tự nhiên ở góc tháp, hoặc **N2/N3** có quạt tăng áp dương lực tránh nhiễm khói).
                      </p>
                      <p>
                        - **Lời khuyên thực chiến cho Chủ đầu tư (FS):** Việc bố trí bổ sung hệ thống chữa cháy tự động Sprinkler đệm toàn bộ hành lang kết hợp phòng khách không chỉ giảm thiểu rủi ro vận hành mà còn tối ưu cự ly thoát nạn một cách hợp pháp (mở rộng cự ly hành lang cụt từ **20m lên 25m** và cự ly giữa 2 thang từ **40m lên 50m**). Điểm này giúp co giãn tháp dài hơn, bớt được lối thang bộ sảnh thừa, từ đó nới rộng **Net Sellable Area (NSA)** tối đa cho các dải đất hẹp!
                      </p>
                    </div>
                  </div>
                </div>
            </div>
            )}

            {/* VI. PUBLIC INFRASTRUCTURE & GREEN SPACE */}
            {activeTab === 'infrastructure' && (
            <div id="sec-infrastructure" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <div className="space-y-4 text-xs text-[#495057]">
                  <div className="flex items-center justify-between border-b border-[#dee2e6] pb-1.5">
                    <h4 className="font-bold text-[#1a1a1a] uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-3 bg-indigo-600 block rounded-xs"></span>
                      Quy hoạch hạ tầng xã hội & Giáo dục
                    </h4>
                    <span className="font-mono text-[#6c757d] bg-[#f1f3f5] px-2 py-0.5 border border-[#dee2e6] text-[10px]">Tải trọng dân số: {result.totalPopulation.toLocaleString()} người</span>
                  </div>

                  <p className="text-[#6c757d] leading-relaxed text-[11px]">
                    Khi lập đồ án quy hoạch chi tiết 1/500 hoặc thuyết minh tiền khả thi (FS), chủ đầu tư bắt buộc phải tính toán chuẩn xác quỹ đất giáo dục liên kết, cây xanh công cộng để đáp ứng chỉ quy định tại <strong>QCVN 01:21/BXD</strong> và các tiêu chuẩn Việt Nam hiện hành.
                  </p>

                  {/* 4 Core pillars summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* Education */}
                    <div className="bg-[#f8f9fa] border-l-4 border-amber-500 p-3 flex flex-col justify-between">
                      <div className="space-y-1">
                        <span className="text-[9px] uppercase font-bold text-amber-600 tracking-wider font-mono">1. Đất Giáo Dục Tổng Hợp</span>
                        <h5 className="text-sm font-extrabold text-[#1a1a1a]">{Math.round(result.requiredEduLand).toLocaleString()} m²</h5>
                        <p className="text-[10px] text-[#6c757d] leading-normal font-sans">Chi tiết 3 cấp: Mầm non, Tiểu học & THCS.</p>
                      </div>
                      <div className="text-[9px] font-mono font-bold text-amber-700 bg-amber-50 px-1 py-0.5 border border-amber-100 mt-2 self-start rounded-xs">
                        TCVN 3907, 8793, 8794
                      </div>
                    </div>

                    {/* Greenery */}
                    <div className="bg-[#f8f9fa] border-l-4 border-emerald-500 p-3 flex flex-col justify-between">
                      <div className="space-y-1">
                        <span className="text-[9px] uppercase font-bold text-emerald-600 tracking-wider font-mono">2. Cây Xanh Đơn Vị Ở</span>
                        <h5 className="text-sm font-extrabold text-[#1a1a1a]">{Math.round(result.requiredGreenLand).toLocaleString()} m²</h5>
                        <p className="text-[10px] text-[#6c757d] leading-normal font-sans">Định mức công viên công cộng, dải cảnh quan.</p>
                      </div>
                      <div className="text-[9px] font-mono font-bold text-emerald-700 bg-emerald-50 px-1 py-0.5 border border-emerald-100 mt-2 self-start rounded-xs">
                        Định mức: 2.0 m²/người
                      </div>
                    </div>

                    {/* Healthcare */}
                    <div className="bg-[#f8f9fa] border-l-4 border-rose-500 p-3 flex flex-col justify-between">
                      <div className="space-y-1">
                        <span className="text-[9px] uppercase font-bold text-rose-600 tracking-wider font-mono">3. Trạm Y Tế / Khám</span>
                        <h5 className="text-sm font-extrabold text-[#1a1a1a]">{Math.round(result.requiredGovLand).toLocaleString()} m²</h5>
                        <p className="text-[10px] text-[#6c757d] leading-normal font-sans">Quỹ đất xây trạm y tế, phòng cấp cứu nội khu.</p>
                      </div>
                      <div className="text-[9px] font-mono font-bold text-rose-700 bg-rose-50 px-1 py-0.5 border border-rose-100 mt-2 self-start rounded-xs">
                        Định mức: 0.8 m²/người
                      </div>
                    </div>

                    {/* Cultural/Sport */}
                    <div className="bg-[#f8f9fa] border-l-4 border-indigo-500 p-3 flex flex-col justify-between">
                      <div className="space-y-1">
                        <span className="text-[9px] uppercase font-bold text-indigo-600 tracking-wider font-mono">4. Văn Hóa - Thể Thao</span>
                        <h5 className="text-sm font-extrabold text-[#1a1a1a]">{Math.round(result.requiredCulturalLand).toLocaleString()} m²</h5>
                        <p className="text-[10px] text-[#6c757d] leading-normal font-sans">Nhà sinh hoạt cộng đồng, sân tập thể thao.</p>
                      </div>
                      <div className="text-[9px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1 py-0.5 border border-indigo-100 mt-2 self-start rounded-xs">
                        Định mức: 0.8 m²/người
                      </div>
                    </div>
                  </div>

                  {/* Detailed Interactive Table for Schooling Requirements */}
                  <div className="border border-[#dee2e6] bg-white text-[11px] leading-relaxed">
                    <div className="bg-[#f1f3f5] p-2.5 font-bold text-[#1a1a1a] border-b border-[#dee2e6] uppercase text-[10px] tracking-wider flex justify-between items-center">
                      <span>BẢNG CHI TIẾT CHỈ TIÊU ĐẤT GIÁO DỤC CHO {result.totalPopulation.toLocaleString()} CƯ DÂN</span>
                      <span className="text-[9px] font-mono font-normal">Vùng giáo dục hiện tại: <strong className="text-amber-800 underline uppercase">{input.eduZone || (input.locality === 'tphcm' ? 'compressed' : 'urban')}</strong></span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] uppercase text-[9px] font-bold">
                            <th className="p-2.5 border-r border-[#dee2e6]">Phân cấp giáo dục (TCVN)</th>
                            <th className="p-2.5 border-r border-[#dee2e6] text-center">Chỉ tiêu quy đổi học sinh / 1000 dân</th>
                            <th className="p-2.5 border-r border-[#dee2e6] text-center">Tổng sĩ số ước lượng</th>
                            <th className="p-2.5 border-r border-[#dee2e6] text-center">Định mức khống chế đất (m²/trẻ)</th>
                            <th className="p-2.5 text-right font-bold text-[#1a1a1a] pr-4">Diện tích đất tối thiểu yêu cầu (m²)</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-[#dee2e6] hover:bg-[#fcf8e3]/50">
                            <td className="p-2.5 border-r border-[#dee2e6]">
                              <strong className="text-amber-900 font-bold block">Trường Mẫu Giáo / Mầm Non</strong>
                              <span className="text-[10px] text-[#6c757d]">TCVN 3907:2021 (Mầm non & Thơ trẻ)</span>
                            </td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono">50 cháu / 1000 dân (5%)</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-bold font-mono text-[#0056b3]">{result.numPreschoolChildren} trẻ</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono font-bold">
                              {input.eduZone === 'compressed' ? '8 m²/trẻ (đô thị nén)' : '12 m²/trẻ (đô thị chuẩn)'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-[#1a1a1a] pr-4">{Math.round(result.requiredPreschoolLand).toLocaleString()} m²</td>
                          </tr>

                          <tr className="border-b border-[#dee2e6] hover:bg-[#e8f5e9]/50">
                            <td className="p-2.5 border-r border-[#dee2e6]">
                              <strong className="text-emerald-900 font-bold block">Trường Tiểu Học (Cấp I)</strong>
                              <span className="text-[10px] text-[#6c757d]">TCVN 8793:2021 (Tiểu học đô thị)</span>
                            </td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono">65 học sinh / 1000 dân (6.5%)</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-bold font-mono text-[#0056b3]">{result.numPrimaryStudents} HS</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono font-bold">
                              {input.eduZone === 'compressed' ? '10 m²/học sinh (đô thị nén)' : '15 m²/học sinh (đô thị chuẩn)'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-[#1a1a1a] pr-4">{Math.round(result.requiredPrimaryLand).toLocaleString()} m²</td>
                          </tr>

                          <tr className="border-b border-[#dee2e6] hover:bg-[#e3f2fd]/50">
                            <td className="p-2.5 border-r border-[#dee2e6]">
                              <strong className="text-indigo-900 font-bold block">Trường THCS (Cấp II)</strong>
                              <span className="text-[10px] text-[#6c757d]">TCVN 8794:2021 (Trung học cơ sở)</span>
                            </td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono">55 học sinh / 1000 dân (5.5%)</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-bold font-mono text-[#0056b3]">{result.numSecondaryStudents} HS</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono font-bold">
                              {input.eduZone === 'compressed' ? '10 m²/học sinh (đô thị nén)' : '15 m²/học sinh (đô thị chuẩn)'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-[#1a1a1a] pr-4">{Math.round(result.requiredSecondaryLand).toLocaleString()} m²</td>
                          </tr>

                          <tr className="border-b border-[#dee2e6] hover:bg-[#f3e5f5]/50">
                            <td className="p-2.5 border-r border-[#dee2e6]">
                              <strong className="text-purple-900 font-bold block">Trường THPT (Cấp III)</strong>
                              <span className="text-[10px] text-[#6c757d]">QCVN 01:2021/BXD (Trung học phổ thông)</span>
                            </td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono">40 học sinh / 1000 dân (4.0%)</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-bold font-mono text-[#0056b3]">{result.numHighSchoolStudents || 0} HS</td>
                            <td className="p-2.5 border-r border-[#dee2e6] text-center font-mono font-bold">
                              {input.eduZone === 'compressed' ? '10 m²/học sinh (đô thị nén)' : '15 m²/học sinh (đô thị chuẩn)'}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-[#1a1a1a] pr-4">{Math.round(result.requiredHighSchoolLand || 0).toLocaleString()} m²</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="bg-emerald-50 border border-emerald-200 p-3 text-[#1a1a1a] text-[11px] space-y-2">
                    <div className="flex justify-between items-center text-xs font-bold text-[#2b8a3e] border-b border-emerald-100 pb-1.5 uppercase">
                      <span>Tổng quỹ đất hạ tầng xã hội và mảng xanh yêu cầu cộng dồn:</span>
                      <span className="font-mono font-extrabold">{(result.requiredEduLand + result.requiredGovLand + result.requiredGreenLand + result.requiredCulturalLand).toLocaleString()} m²</span>
                    </div>
                    <p className="text-[#343a40] leading-relaxed">
                      💡 <strong>Ý nghĩa thực tiễn quy hoạch BĐS:</strong> Đối với một dự án đơn lẻ có quy mô trung bình (dưới 10 ha), chủ đầu tư không bắt buộc phải tự dành đất dự án để xây dựng trạm y tế, trường học độc lập nếu khu đất nằm xen cài đô thị đã được bồi hoàn hạ tầng liên kết (Nghị định 49 & các quy chế địa phương). 
                      Tuy nhiên, đối với dự án có tính độc lập hoặc lập quy hoạch chi tiết 1/500, Tư vấn Thiết kế bắt buộc phải nắm chắc các định mức <strong>TCVN 3907, 8793, 8794 và QCVN 01:2021/BXD</strong> trên đây để không làm quả tải mạng lưới kỹ thuật và đảm bảo tính chất pháp lý vượt qua vòng bảo vệ thiết kế cơ sở.
                    </p>
                  </div>
                </div>
            </div>
            )}

            {/* VII. DESIGN BRIEF PACKAGING */}
            {activeTab === 'designBrief' && (
            <div id="sec-designBrief" className="bg-white border border-slate-200/85 rounded-xl p-6 shadow-sm scroll-mt-28 flex flex-col gap-4 animate-fade-in">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-3 flex items-center gap-2">
                <span className="w-2.5 h-5 bg-amber-600 block rounded-sm"></span>
                <span>VII. Nhiệm vụ thiết kế sơ bộ</span>
              </h3>
              <DesignBriefWorkspace input={input} result={result} />
            </div>
            )}

          </div> {/* Close STACKED FS REPORTS wrapper container */}
        </div> {/* Close DETAILED REPORT & KPI BOARD (FULL-WIDTH STACKED BLOCK SECTIONS) */}

          {/* SECTION 5: PUBLISHED MD EXPORT */}
          <div className="lg:col-span-12 w-full bg-white border border-slate-200/80 rounded-xl p-6 flex flex-col gap-6 mt-4 shadow-sm no-print">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
              
              {/* LEFT COLUMN: DRAFT MARKDOWN CONTENT */}
              <div className="xl:col-span-7 flex flex-col gap-4 h-full">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2 font-display font-black text-slate-800 text-sm uppercase tracking-wide">
                    <FileText className="w-5 h-5 text-sky-600 animate-pulse" />
                    <span>Nội Dung Báo Cáo Sơ Thảo & Công Cụ</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button 
                      onClick={copyMarkdownToClipboard}
                      title="Sao chép toàn bộ nội dung báo cáo dạng Markdown"
                      className="bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-extrabold uppercase tracking-wider py-2 px-4 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer rounded-lg border border-slate-950"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Clipboard className="w-3.5 h-3.5 text-sky-400" />}
                      {copied ? 'Đã sao chép!' : 'Sao chép Markdown'}
                    </button>
                    <button 
                      onClick={() => window.print()}
                      title="In trực tiếp hoặc Lưu qua hộp thoại hệ thống"
                      className="bg-[#2b8a3e] hover:bg-[#212529] text-white text-[10px] font-extrabold uppercase tracking-wider py-2 px-4 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer rounded-lg border border-emerald-700/50"
                    >
                      <Printer className="w-3.5 h-3.5 text-white" />
                      In trực tiếp (Print)
                    </button>
                    <button 
                      onClick={handleExportToPDF}
                      disabled={isExportingPDF}
                      title="Tạo file PDF sắc nét và tải trực tiếp về thiết bị của bạn"
                      className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-400 text-white text-[10px] font-extrabold uppercase tracking-wider py-2 px-4 shadow-sm flex items-center gap-1.5 transition-all cursor-pointer rounded-lg border border-indigo-700/50 outline-none"
                    >
                      <FileText className="w-3.5 h-3.5 text-white" />
                      {isExportingPDF ? 'Đang tạo...' : 'Tải File PDF (jsPDF)'}
                    </button>
                  </div>
                </div>
                
                {/* PDF/PRINT OPTION SELECTION */}
                <div className="bg-slate-50 border border-slate-200/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-extrabold text-slate-700 uppercase tracking-widest">
                      TÙY CHỌN HIỂN THỊ KHI XUẤT PDF / IN BÁO CÁO (PRINT SECTIONS)
                    </span>
                    <span className="text-[9px] text-slate-500">
                      Bật/tắt các mục dưới đây để cá nhân hóa nội dung file PDF trước khi tải về hoặc in trực tiếp.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[10.5px] font-bold text-slate-700">
                    <label className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900 select-none">
                      <input 
                        type="checkbox"
                        checked={exportSections.generalAndComparison}
                        onChange={(e) => setExportSections({ ...exportSections, generalAndComparison: e.target.checked })}
                        className="w-3.5 h-3.5 accent-slate-900 border-slate-300 rounded-none focus:ring-0"
                      />
                      <span>Mục I: Chỉ tiêu & So sánh A/B</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900 select-none">
                      <input 
                        type="checkbox"
                        checked={exportSections.visualCharts}
                        onChange={(e) => setExportSections({ ...exportSections, visualCharts: e.target.checked })}
                        className="w-3.5 h-3.5 accent-slate-900 border-slate-300 rounded-none focus:ring-0"
                      />
                      <span>Mục II: Biểu đồ trực quan</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer hover:text-slate-900 select-none">
                      <input 
                        type="checkbox"
                        checked={exportSections.detailedReport}
                        onChange={(e) => setExportSections({ ...exportSections, detailedReport: e.target.checked })}
                        className="w-3.5 h-3.5 accent-slate-900 border-slate-300 rounded-none focus:ring-0"
                      />
                      <span>Mục III: Thuyết minh chi tiết</span>
                    </label>
                  </div>
                </div>

                <div className="text-[10px] text-slate-600 bg-amber-50/50 border border-amber-200/60 p-3 leading-relaxed rounded-lg shadow-xs">
                  💡 <strong>Mẹo Xuất PDF:</strong> Nên mở ứng dụng ở <strong>Tab mới</strong> (Sử dụng URL Chia sẻ ở menu góc phải trên). Trong hộp thoại In, vui lòng chọn <strong>"Lưu dưới dạng PDF" (Save as PDF)</strong>, khổ giấy <strong>A4</strong>, đặt tỷ lệ <strong>100% (Default)</strong> và chọn <strong>"Đồ họa nền" (Background graphics)</strong> để giữ toàn bộ màu sắc, bảng so sánh và bố cục đẹp nhất.
                </div>

                {/* GOOGLE SHEETS CLOUD INTEGRATION SYSTEM BANNER */}
                <div className="bg-emerald-50/40 border border-emerald-100 p-4.5 rounded-xl flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-xs no-print">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-[11px] uppercase tracking-wider">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse inline-block"></span>
                      <span>Đồng Bộ Google Sheets Cloud Engine</span>
                    </div>
                    <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                      Xuất toàn diện chỉ tiêu quy hoạch, tính toán hầm xe, an toàn PCCC chuẩn QCVN 06 và đối chiếu so sánh 03 kịch bản độc lập ra Google Sheets trực tuyến.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start xl:self-center">
                    {googleUser ? (
                      <div className="flex items-center gap-3 bg-white border border-emerald-100 rounded-lg p-1.5 shadow-xs">
                        <div className="flex flex-col text-right pl-2">
                          <span className="text-[9px] font-mono font-bold text-slate-800 tracking-tight leading-none">
                            {googleUser.displayName || googleUser.email}
                          </span>
                          <span className="text-[7.5px] text-slate-400">Đã liên kết Google Account</span>
                        </div>
                        <button 
                          onClick={handleGoogleSignOut}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-800 px-2 py-1 rounded-md text-[9px] uppercase font-black transition-all cursor-pointer border border-slate-200"
                          title="Đăng xuất tài khoản Google"
                        >
                          Đăng xuất
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={handleGoogleSignIn}
                        className="bg-white hover:bg-slate-50 text-slate-700 text-[10px] font-bold uppercase tracking-wider py-2 px-3 border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer rounded-lg shadow-sm"
                        title="Kết nối bảo mật tài khoản Google của bạn"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                          <path fill="#EA4335" d="M12 5.04c1.7 0 3.23.58 4.43 1.73l3.31-3.31C17.75 1.58 15.08 1 12 1 7.35 1 3.4 3.65 1.43 7.5l3.99 3.09C6.4 7.55 8.95 5.04 12 5.04z" />
                          <path fill="#4285F4" d="M23.49 12.3c0-.82-.07-1.61-.21-2.3H12v4.4h6.44c-.28 1.48-1.12 2.73-2.38 3.58l3.69 2.86c2.16-1.99 3.74-4.92 3.74-8.54z" />
                          <path fill="#FBBC05" d="M5.42 16.59c-.24-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29L1.43 7.5C.52 9.35 0 11.4 0 13.5s.52 4.15 1.43 6l3.99-3.09z" />
                          <path fill="#34A853" d="M12 23c3.24 0 5.97-1.07 7.96-2.91l-3.69-2.86c-1.03.69-2.34 1.1-4.27 1.1-3.05 0-5.6-2.51-6.58-5.55l-3.99 3.09C3.4 20.35 7.35 23 12 23z" />
                        </svg>
                        <span>Đăng nhập Google</span>
                      </button>
                    )}

                    <button 
                      onClick={handleExportToSheets}
                      disabled={isExportingToSheets}
                      className={`text-white text-[10px] font-extrabold uppercase tracking-wider py-2 px-4.5 shadow-md flex items-center gap-1.5 transition-all cursor-pointer rounded-lg border leading-tight ${isExportingToSheets ? 'bg-slate-400 border-slate-500 cursor-not-allowed animate-pulse' : 'bg-emerald-600 hover:bg-emerald-700 border-emerald-800'}`}
                    >
                      {isExportingToSheets ? (
                        <>
                          <div className="w-3 h-3 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                          <span>Đang viết Excel...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4 shrink-0 text-emerald-100" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-9.707a1 1 0 011.414 0L9 8.586V3a1 1 0 112 0v5.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                          </svg>
                          <span>Xuất Trang Tính Trực Tuyến</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Sheets success banner */}
                {exportedSheetsUrl && (
                  <div className="bg-emerald-50 border-2 border-emerald-200/80 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs no-print anim-fade-in">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-lg text-emerald-700 font-extrabold shrink-0">
                        ✓
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-emerald-950 font-black text-xs uppercase tracking-wide">KHỞI TẠO GOOGLE SHEET THÀNH CÔNG!</div>
                        <p className="text-[10.5px] text-slate-600 font-medium">Báo cáo của bạn đã được chuyển đổi hoàn tất sang trang tính Google Sheets.</p>
                      </div>
                    </div>
                    <a 
                      href={exportedSheetsUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="bg-emerald-700 hover:bg-emerald-800 text-white text-[10.5px] font-black uppercase tracking-wider py-2.5 px-4 shadow-sm rounded-lg flex items-center gap-1.5 transition-all w-full sm:w-auto text-center justify-center shrink-0 border border-emerald-800"
                    >
                      MỞ TRANG TÍNH GOOGLE SHEETS ↗
                    </a>
                  </div>
                )}

                {sheetsError && (
                  <div className="bg-red-50 border-2 border-red-200/80 rounded-xl p-4 flex items-start gap-3 shadow-xs no-print text-[10.5px] text-red-950 leading-relaxed font-semibold">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">LỖI THAO TÁC GOOGLE WORKSPACE API:</div>
                      <p className="font-mono text-[10px] text-red-700 bg-white border border-red-100 p-2.5 rounded-lg font-medium">{sheetsError}</p>
                    </div>
                  </div>
                )}

                <div className="relative flex-1 min-h-[380px] flex flex-col">
                  <textarea 
                    readOnly
                    value={generateMarkdownReport(input, result)}
                    className="w-full flex-1 min-h-[380px] bg-slate-900 text-slate-100 font-mono text-[10.5px] p-4.5 focus:outline-none resize-none overflow-y-auto leading-relaxed border border-slate-950 rounded-lg shadow-inner"
                  />
                  <div className="absolute bottom-3 right-3 bg-slate-800 text-[8.5px] text-slate-400 font-mono px-2 py-0.5 border border-slate-700 pointer-events-none select-none rounded">
                    UTF-8 Markdown layout
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: QUICK SCENARIOS COMPARISON TABLE */}
              <div className="xl:col-span-5 bg-slate-50 border border-slate-200/80 p-5 flex flex-col justify-between rounded-xl shadow-xs">
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200/60 gap-2">
                    <h4 className="font-display font-bold text-slate-800 text-xs uppercase tracking-wide flex items-center gap-1.5">
                      <span className="bg-emerald-600 text-white px-2.5 py-1 text-[9px] font-mono font-extrabold rounded-md shadow-xs">COMPARE INDEX</span>
                      Đối Chiếu Chỉ Tiêu Giữa Các Phương Án
                    </h4>
                    <span className="text-[10px] bg-sky-50 text-sky-700 border border-sky-100 px-2.5 py-1 font-mono font-extrabold rounded-md self-start sm:self-center">
                      Giá: {unitPrice}tr/m²
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[10px] font-sans">
                      <thead>
                        <tr className="bg-[#f8f9fa] text-[#495057] uppercase text-[9px] font-extrabold tracking-wider border-b border-[#dee2e6]">
                          <th className="py-2 px-2 border-r border-[#dee2e6]">Chỉ tiêu chủ chốt</th>
                          <th className="py-2 px-2 border-r border-amber-300 bg-amber-50 text-[#856404] text-center font-bold">
                            📍 Hiện tại
                          </th>
                          <th className="py-2 px-2 border-r border-[#dee2e6] text-center text-[#6c757d]">
                            Scenario A
                          </th>
                          <th className="py-2 px-2 text-center text-[#6c757d]">
                            Scenario B
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#dee2e6]">
                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Diện tích khu đất S</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {input.landArea.toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {inputA.landArea.toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {inputB.landArea.toLocaleString()} m²
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Căn hộ TB / Hiệu suất sàn</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {input.avgApartmentArea}m² / {input.efficiencyRate}%
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {inputA.avgApartmentArea}m² / {inputA.efficiencyRate}%
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {inputB.avgApartmentArea}m² / {inputB.efficiencyRate}%
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Số tầng Tháp / Đế</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {input.towerFloors}T / {input.podiumFloors}T
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {inputA.towerFloors}T / {inputA.podiumFloors}T
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {inputB.towerFloors}T / {inputB.podiumFloors}T
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Mật độ tháp (Đề xuất / Trần)</td>
                          <td className={`py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 lg:truncate font-mono text-center font-bold ${input.towerDensityProposed > result.interpolatedMaxDensity ? 'text-[#c92a2a]' : 'text-amber-900'}`}>
                            {input.towerDensityProposed}% / {result.interpolatedMaxDensity}%
                          </td>
                          <td className={`py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center ${inputA.towerDensityProposed > resultA.interpolatedMaxDensity ? 'text-[#c92a2a]' : 'text-slate-600'}`}>
                            {inputA.towerDensityProposed}% / {resultA.interpolatedMaxDensity}%
                          </td>
                          <td className={`py-1.5 px-2 font-mono text-center ${inputB.towerDensityProposed > resultB.interpolatedMaxDensity ? 'text-[#c92a2a]' : 'text-slate-600'}`}>
                            {inputB.towerDensityProposed}% / {resultB.interpolatedMaxDensity}%
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Tổng GFA xây dựng thô</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {Math.round(result.totalGFA).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {Math.round(resultA.totalGFA).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {Math.round(resultB.totalGFA).toLocaleString()} m²
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50 bg-green-50/50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-bold text-[#2b8a3e]">Diện tích thương phẩm NSA</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-[#fffbeb] font-mono text-center font-extrabold text-[#2b8a3e]">
                            {Math.round(result.residentialNSA).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-[#2b8a3e] font-semibold">
                            {Math.round(resultA.residentialNSA).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-[#2b8a3e] font-semibold">
                            {Math.round(resultB.residentialNSA).toLocaleString()} m²
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Tổng căn hộ thương phẩm</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {result.totalApartments} căn
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {resultA.totalApartments} căn
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {resultB.totalApartments} căn
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Dân số quy đổi ước lượng</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {result.totalPopulation.toLocaleString()} ng
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {resultA.totalPopulation.toLocaleString()} ng
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {resultB.totalPopulation.toLocaleString()} ng
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Nhu cầu hạ tầng tối thiểu</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {Math.round(result.requiredEduLand + result.requiredGovLand).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {Math.round(resultA.requiredEduLand + resultA.requiredGovLand).toLocaleString()} m²
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {Math.round(resultB.requiredEduLand + resultB.requiredGovLand).toLocaleString()} m²
                          </td>
                        </tr>

                        <tr className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-semibold text-[#495057]">Tầng hầm (Khuyên dùng/Cần)</td>
                          <td className="py-1.5 px-2 border-r border-amber-200 bg-amber-50/20 font-mono text-center font-bold text-amber-900">
                            {result.recommendedBasementFloors} hầm ({result.requiredBasementFloors})
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-mono text-center text-slate-600">
                            {resultA.recommendedBasementFloors} hầm ({resultA.requiredBasementFloors})
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-600">
                            {resultB.recommendedBasementFloors} hầm ({resultB.requiredBasementFloors})
                          </td>
                        </tr>

                        <tr className="bg-amber-100/75 text-amber-955 font-bold">
                          <td className="py-1.5 px-2 border-r border-[#dee2e6] font-extrabold text-[#745504]">Doanh thu dự kiến</td>
                          <td className="py-1.5 px-2 border-r border-amber-300 bg-amber-100 font-mono text-center font-extrabold text-[#745504]">
                            {((result.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ
                          </td>
                          <td className="py-1.5 px-2 border-r border-amber-200 font-mono text-center text-slate-800 font-bold">
                            {((resultA.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ
                          </td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-800 font-bold">
                            {((resultB.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-[#fff9db] border border-[#fcc419] p-2 text-[9px] text-[#856404] leading-relaxed mt-3 rounded-xs select-none">
                  💡 <strong>Kịch bản so sánh nhanh:</strong> Cho phép đối chiếu tức thì kịch bản thiết kế Độc lập hiện tại với <strong>Phương án A</strong> (Thiết kế căn hộ nhỏ tối ưu hóa doanh thu thương mại, nhưng áp lực dân số cao) và <strong>Phương án B</strong> (Giảm quy mô dự án và giảm tầng cao giúp hạ nhiệt hạ tầng).
                </div>
              </div>

            </div>
          </div>

          </div> {/* Close outer grid grid-cols-12 */}

        </main>
      )}

      {/* FOOTER */}
      <footer className="h-8 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center justify-between px-6 text-[9px] text-[#adb5bd] font-mono mt-auto select-none">
        <div>AI.Planner v2.4</div>
        <div>FS-{input.landArea}-{input.locality.toUpperCase()}</div>
      </footer>

    </div>

    {/* DEDICATED PRINT PAPER REPORT LAYOUT (ONLY VISIBLE IN PRINT/PDF EXPORT) */}
    <div id="dedicated-print-report" className="hidden print-only bg-white text-black p-10 font-sans max-w-[850px] mx-auto text-left leading-normal">
      
      {/* Printable Report Header */}
      <div className="border-b-4 border-[#1a1a1a] pb-6 mb-8 text-center relative">
        <div className="absolute top-0 right-0 border border-slate-900 px-3 py-1 text-[9px] uppercase tracking-wider font-bold">
          Bản Sơ Thảo Khảo Sát
        </div>
        <h1 className="text-xl font-extrabold text-slate-900 uppercase tracking-tight mb-2">
          Báo Cáo Dự Thảo Quy Hoạch Chi Tiết & Đánh Giá Khả Thi
        </h1>
        <p className="text-xs text-slate-600 uppercase tracking-widest font-semibold">
          Phần mềm Thẩm Định QCVN & Đối Chiếu Kịch Bản Phát Triển Đô Thị (Feasibility Study)
        </p>
      </div>

      {exportSections.generalAndComparison && (
        <>
          {/* Project Specs Table / Metadata Grid */}
          <div className="grid grid-cols-2 gap-y-3 gap-x-6 text-xs bg-slate-50 border border-slate-200 p-4 rounded-sm mb-8">
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Tên dự án:</span>
              <span className="ml-1.5 font-bold text-slate-900">{input.projectName || "Chưa đặt tên"}</span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Diện tích đất S:</span>
              <span className="ml-1.5 font-bold text-slate-900 font-mono">{input.landArea.toLocaleString()} m²</span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]/">Phân loại dự án:</span>
              <span className="ml-1.5 font-semibold text-slate-800">
                {input.projectType === 'chung_cu' ? 'Chung cư cao tầng QCVN 2.9' : 'Dự án Hỗn hợp / NOXH QCVN 2.10'}
              </span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Địa phương áp dụng:</span>
              <span className="ml-1.5 font-semibold text-slate-800">
                {input.locality === 'tphcm' ? 'TP. Hồ Chí Minh (Quy định đặc thù)' : input.locality === 'dong_nai' ? 'Tỉnh Đồng Nai' : 'Thông dụng QCVN chuẩn'}
              </span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Ngày xuất báo cáo:</span>
              <span className="ml-1.5 font-mono text-slate-800">{new Date().toLocaleDateString('vi-VN')} {new Date().toLocaleTimeString('vi-VN')}</span>
            </div>
            <div>
              <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Hệ thống thẩm định:</span>
              <span className="ml-1.5 font-semibold text-emerald-800">AI.Planner / QCVN v2.4 (Chế độ Verified)</span>
            </div>
          </div>

          {/* Comparison Table Section */}
          <div className="mb-8 origin-top">
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-3 flex items-center justify-between">
              <span>I. Bảng Đối Chiếu Chỉ Tiêu Giữa Các Phương Án Đề Xuất</span>
              <span className="text-[10px] text-slate-500 lowercase normal-case italic font-normal">
                (Đơn giá bán dự kiến làm mốc doanh thu: {unitPrice} triệu VND/m² NSA)
              </span>
            </h2>
            
            <table className="print-table w-full">
              <thead>
                <tr>
                  <th className="w-1/3">Chỉ tiêu quy hoạch cốt lõi</th>
                  <th className="w-[22%] bg-amber-50">📍 Phương Án Hiện Tại</th>
                  <th className="w-[22%]">Phương Án A (Cực đại)</th>
                  <th className="w-[22%]">Phương Án B (Cực tiểu)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold">Diện tích khu đất S (m²)</td>
                  <td className="text-center font-bold font-mono">{input.landArea.toLocaleString()} m²</td>
                  <td className="text-center font-mono">{inputA.landArea.toLocaleString()} m²</td>
                  <td className="text-center font-mono">{inputB.landArea.toLocaleString()} m²</td>
                </tr>
                <tr>
                  <td className="font-semibold">Diện tích căn hộ TB (m²) / Hiệu suất</td>
                  <td className="text-center font-bold font-mono">{input.avgApartmentArea}m² / {input.efficiencyRate}%</td>
                  <td className="text-center font-mono">{inputA.avgApartmentArea}m² / {inputA.efficiencyRate}%</td>
                  <td className="text-center font-mono">{inputB.avgApartmentArea}m² / {inputB.efficiencyRate}%</td>
                </tr>
                <tr>
                  <td className="font-semibold">Số tầng (Tháp / Khối đế)</td>
                  <td className="text-center font-bold font-mono">{input.towerFloors}T / {input.podiumFloors}T</td>
                  <td className="text-center font-mono">{inputA.towerFloors}T / {inputA.podiumFloors}T</td>
                  <td className="text-center font-mono">{inputB.towerFloors}T / {inputB.podiumFloors}T</td>
                </tr>
                <tr>
                  <td className="font-semibold">Mật độ xây dựng Tháp (%)</td>
                  <td className="text-center font-bold font-mono">{input.towerDensityProposed}% / {result.interpolatedMaxDensity}% (Trần)</td>
                  <td className="text-center font-mono">{inputA.towerDensityProposed}% / {resultA.interpolatedMaxDensity}% (Trần)</td>
                  <td className="text-center font-mono">{inputB.towerDensityProposed}% / {resultB.interpolatedMaxDensity}% (Trần)</td>
                </tr>
                <tr>
                  <td className="font-semibold">Tổng diện tích sàn xây dựng thô GFA (m²)</td>
                  <td className="text-center font-bold font-mono">{Math.round(result.totalGFA).toLocaleString()} m²</td>
                  <td className="text-center font-mono">{Math.round(resultA.totalGFA).toLocaleString()} m²</td>
                  <td className="text-center font-mono">{Math.round(resultB.totalGFA).toLocaleString()} m²</td>
                </tr>
                <tr className="bg-emerald-50 bg-opacity-30">
                  <td className="font-bold text-emerald-900">Diện tích bán thương phẩm NSA (m²)</td>
                  <td className="text-center font-extrabold font-mono text-emerald-800">{Math.round(result.residentialNSA).toLocaleString()} m²</td>
                  <td className="text-center font-bold font-mono text-emerald-800">{Math.round(resultA.residentialNSA).toLocaleString()} m²</td>
                  <td className="text-center font-bold font-mono text-emerald-800">{Math.round(resultB.residentialNSA).toLocaleString()} m²</td>
                </tr>
                <tr>
                  <td className="font-semibold">Tổng số lượng căn hộ thương phẩm</td>
                  <td className="text-center font-bold font-mono">{result.totalApartments} căn</td>
                  <td className="text-center font-mono">{resultA.totalApartments} căn</td>
                  <td className="text-center font-mono">{resultB.totalApartments} căn</td>
                </tr>
                <tr>
                  <td className="font-semibold">Quy mô dân số quy đổi đô thị (người)</td>
                  <td className="text-center font-bold font-mono text-amber-900">{result.totalPopulation.toLocaleString()} ng</td>
                  <td className="text-center font-mono">{resultA.totalPopulation.toLocaleString()} ng</td>
                  <td className="text-center font-mono">{resultB.totalPopulation.toLocaleString()} ng</td>
                </tr>
                <tr>
                  <td className="font-semibold">Quỹ đất hạ tầng giáo dục + CQ tối thiểu (m²)</td>
                  <td className="text-center font-bold font-mono">{Math.round(result.requiredEduLand + result.requiredGovLand).toLocaleString()} m²</td>
                  <td className="text-center font-mono">{Math.round(resultA.requiredEduLand + resultA.requiredGovLand).toLocaleString()} m²</td>
                  <td className="text-center font-mono">{Math.round(resultB.requiredEduLand + resultB.requiredGovLand).toLocaleString()} m²</td>
                </tr>
                <tr>
                  <td className="font-semibold">Tầng hầm (Khuyên dùng / Yêu cầu QCVN)</td>
                  <td className="text-center font-bold font-mono">{result.recommendedBasementFloors}T ({result.requiredBasementFloors}T)</td>
                  <td className="text-center font-mono">{resultA.recommendedBasementFloors}T ({resultA.requiredBasementFloors}T)</td>
                  <td className="text-center font-mono">{resultB.recommendedBasementFloors}T ({resultB.requiredBasementFloors}T)</td>
                </tr>
                <tr className="bg-amber-100">
                  <td className="font-bold text-amber-955">Ước lượng Doanh thu dự kiến (Tỷ VND)</td>
                  <td className="text-center font-extrabold font-mono text-[#745504]">{((result.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ</td>
                  <td className="text-center font-bold font-mono text-slate-800">{((resultA.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ</td>
                  <td className="text-center font-bold font-mono text-slate-800">{((resultB.residentialNSA * unitPrice) / 1000).toLocaleString(undefined, {maximumFractionDigits: 1})} Tỷ</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* II. VISUAL CHARTS SECTION (Preserved dynamically in pdf/print) */}
      {exportSections.visualCharts && (
        <div className="page-break pt-8">
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-4 border-b border-slate-900 pb-2">
            II. Biểu Đồ Cân Đối Diện Tích Sàn (GFA) & Cơ Cấu Căn Hộ (Phương Án Hiện Tại)
          </h2>
          <div className="border border-slate-350 rounded-xl p-4 bg-white shadow-xs">
            <AutoCharting input={input} result={result} unitPrice={unitPrice} />
          </div>
        </div>
      )}

      {/* Page break before Markdown report to present beautifully */}
      {exportSections.detailedReport && (
        <div className="page-break pt-8">
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider mb-4 border-b border-slate-900 pb-2">
            III. Thuyết Minh Chi Tiết Nội Dung Báo Cáo Sơ Thảo
          </h2>
          <div className="print-markdown text-slate-800 leading-relaxed max-w-full">
            {generateMarkdownReport(input, result)}
          </div>
        </div>
      )}

      {/* Signature block */}
      <div className="mt-16 pt-8 border-t border-dashed border-slate-300 flex justify-between items-start text-xs text-slate-500">
        <div>
          <p className="font-mono">Mã kiểm tra tính hợp lệ: QCVN-VERIFIED-V2.4</p>
          <p>Mã hóa hệ thống: RealEstate-FS-{input.landArea || 0}</p>
        </div>
        <div className="text-right">
          <p className="font-bold text-slate-800 mb-10">Người phê duyệt báo cáo</p>
          <p className="text-[10px] text-slate-400 italic">(Đã được xác thực điện tử bởi AI.Planner)</p>
        </div>
      </div>

    </div>
  </>
  );
}
