import { FSInput, FSResult } from '../types';

/**
 * Creates a beautiful pre-formatted Google Sheet with comprehensive Feasibility Study reporting 
 * and handles any existing comparison scenarios.
 */
export async function exportToGoogleSheets(
  token: string,
  input: FSInput,
  result: FSResult,
  scenarios: { name: string; input: FSInput; result: FSResult }[] = [],
  unitPrice: number = 70 // Commercial/Apartment reference price
): Promise<string> {
  const dateStr = new Date().toLocaleDateString('vi-VN');
  const title = `Báo cáo FS Bất động sản - ${input.projectName || 'Dự án'} (${dateStr})`;

  // 1. Create a blank Spreadsheet
  const createResponse = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title,
      },
    }),
  });

  if (!createResponse.ok) {
    const errorDetails = await createResponse.text();
    throw new Error(`Không thể khởi tạo Google Spreadsheet mới: ${errorDetails}`);
  }

  const spreadsheet = await createResponse.json();
  const spreadsheetId = spreadsheet.spreadsheetId;

  // 2. Fetch the dynamic details of the default Sheet (avoid hardcoding 'Sheet1' or sheetId 0)
  const defaultSheet = spreadsheet.sheets?.[0];
  const sheetTitle = defaultSheet?.properties?.title || 'Sheet1';
  const sheetId = defaultSheet?.properties?.sheetId ?? 0;

  // 3. Construct a high-fidelity tabular grid
  const rows: any[][] = [];

  // Header Title block
  rows.push(["BÁO CÁO THẨM ĐỊNH LÝ THUYẾT VÀ TIỀN KHẢ THI (FEASIBILITY STUDY REPORT)"]);
  rows.push([`Tên Dự án: ${input.projectName?.toUpperCase() || 'CHƯA ĐẶT TÊN'}`]);
  rows.push([`Ngày kiểm định: ${dateStr} - Giờ xuất: ${new Date().toLocaleTimeString('vi-VN')}`]);
  rows.push([`Phần mềm hỗ trợ: QCVN FS LAND & PLANNER TOOL PRO`]);
  rows.push([]);

  // SECTION I
  rows.push(["I. THÔNG SỐ ĐẦU VÀO DỰ ÁN (PROJECT INPUT CONFIGURATION)"]);
  rows.push(["Chỉ tiêu thông số kỹ thuật", "Giá trị đầu vào", "Đơn vị tính", "Diễn giải lý thuyết / Thực tế"]);
  rows.push(["1. Tên dự án đầu tư", input.projectName || 'Dự án chưa đặt tên', "-", "Tên thương mại"]);
  rows.push(["2. Diện tích đất quy hoạch (S_đất)", input.landArea, "m²", "Diện tích sổ hồng khu đất"]);
  rows.push(["3. Loại hình công trình", input.projectType === 'chung_cu' ? "Chung cư cao tầng thuần ở" : "Hỗn hợp thương mại kết hợp căn hộ", "-", "Tính chất quy hoạch"]);
  rows.push(["4. Phân vùng hành chính áp dụng", input.locality === 'qcvn' ? "QCVN 01:2021/BXD chung" : input.locality === 'tphcm' ? "TP. Hồ Chí Minh (QĐ riêng)" : "Tỉnh Đồng Nai (QĐ riêng)", "-", "Căn cứ pháp lý tính toán"]);
  rows.push(["5. Quy mô số tầng khối đế", input.podiumFloors, "Tầng", "Khối dịch vụ thương mại phụ trợ"]);
  rows.push(["6. Chiều cao tầng khối đế", input.podiumFloorHeight, "m", "Chiều cao thông thủy trung bình"]);
  rows.push(["7. Mật độ khối đế đề xuất", input.podiumDensityProposed / 100, "%", "Tỷ lệ chiếm đất khối đế"]);
  rows.push(["8. Quy mô số tầng khối tháp", input.towerFloors, "Tầng", "Khối căn hộ cao tầng căn hộ ở"]);
  rows.push(["9. Chiều cao tầng khối tháp", input.towerFloorHeight, "m", "Chiều cao thông thủy trung bình bộ tháp"]);
  rows.push(["10. Mật độ khối tháp đề xuất", input.towerDensityProposed / 100, "%", "Tỷ lệ chiếm đất tháp"]);
  rows.push(["11. Hệ số hiệu dụng thương phẩm", input.efficiencyRate / 100, "%", "Nhiều lõi thang, hành lang ảnh hưởng"]);
  rows.push(["12. Diện tích căn trung thủy bình quân", input.avgApartmentArea, "m²", "Diện tích lọt lòng trung bình"]);
  rows.push(["13. Mật độ hầm tối đa khu đất", input.basementDensity / 100, "%", "Mức độ đào sâu hầm cho phép"]);
  rows.push(["14. Bố trí Sprinkler hành lang", input.pcccHasSprinklers ? "Có hệ thống Sprinkler liên hoàn" : "Không áp dụng", "-", "Ảnh hưởng cự ly thoát nạn QCVN 06"]);
  rows.push([]);

  // SECTION II
  rows.push(["II. CHỈ TIÊU QUY HOẠCH KIẾN TRÚC & HOÀN TIỆN THEO QUY CHUẨN MẬT ĐỘ"]);
  rows.push(["Hạng mục quy hoạch kiến trúc", "Kết quả tính toán", "Đơn vị tính", "Quy định / Phân tích nội suy"])
  rows.push(["1. Mật độ xây dựng khối tháp tối đa", result.interpolatedMaxDensity / 100, "%", "Nội suy tuyến tính QCVN 01:2021 Bảng 2.8"]);
  rows.push(["2. Mật độ xây dựng khối đế tối đa", result.maxPodiumDensityLimit / 100, "%", "Mật độ đế tối đa cho phép"]);
  rows.push(["3. Mật độ đề xuất tổng thể", result.proposedTotalDensity / 100, "%", result.proposedTotalDensity <= result.interpolatedMaxDensity ? "ĐẠT - Hợp lệ theo chuẩn" : "VƯỢT TRẦN quy chuẩn xây dựng"]);
  rows.push(["4. Tổng diện tích sàn GFA (không hầm, mái)", result.totalGFA, "m²", "Tổng diện tích thương mại tháp + đế"]);
  rows.push(["5. GFA khối đế dịch vụ", result.podiumGFA, "m²", "Đế chiếm đất x số tầng đế"]);
  rows.push(["6. GFA khối tháp chung cư", result.towerGFA, "m²", "Tháp chiếm đất x số tầng tháp"]);
  rows.push([]);

  // SECTION III
  rows.push(["III. THƯƠNG PHẨM & QUY MÔ DÂN SỐ DỰ ÁN (NSA & POPULATION)"]);
  rows.push(["Chỉ số thương phẩm thương mại", "Kết quả tính toán", "Đơn vị tính", "Chú thích thực nghiệm"]);
  rows.push(["1. Diện tích thương phẩm Net (NSA)", result.totalNSA, "m²", "Tổng diện tích m² sàn kinh doanh"]);
  rows.push(["- NSA phần căn hộ ở", result.residentialNSA, "m²", "Tỷ lệ NSA căn hộ"]);
  rows.push(["- NSA phần đế thương mại", result.commercialNSA, "m²", "Kinh doanh thương mại thô"]);
  rows.push(["2. Tổng số căn hộ khả thi", result.totalApartments, "Căn", `Avg: ${input.avgApartmentArea}m²`]);
  rows.push(["3. Quy mô số lượng dân cư", result.totalPopulation, "Người", result.populationMethodDesc]);
  rows.push([]);

  // SECTION IV
  rows.push(["IV. QUY QUY ĐỔI HẦM XE - GIAO THÔNG TĨNH (QCVN 04:2021)"]);
  rows.push(["Hạng mục đậu xe & hầm", "Thông số yêu cầu", "Đơn vị", "Định mức quy chuẩn QCVN 04"]);
  rows.push(["1. Chỗ đỗ Xe Ô tô yêu cầu", result.requiredCarSpots, "Chỗ", "Tối thiểu 20m² đỗ xe cho 100m² NSA căn hộ"]);
  rows.push(["- Diện tích đỗ Ô tô lăn bánh (Net)", result.requiredCarArea, "m²", "Chỉ đỗ ô tô tĩnh"]);
  rows.push(["2. Chỗ đỗ Xe Máy yêu cầu", result.requiredMotorbikeSpots, "Chỗ (2 xe/căn)", "Tối thiểu 6m² mỗi căn hộ"]);
  rows.push(["- Diện tích đỗ Xe máy lăn bánh (Net)", result.requiredMotorbikeArea, "m²", "Chỉ đỗ xe máy tĩnh"]);
  rows.push(["3. Diện tích đậu xe thiết kế lý thuyết", result.totalParkingAreaPaper, "m²", "Tổng ô tô + Xe máy"]);
  rows.push(["4. Tổng diện tích sàn hầm thực tế", result.totalParkingAreaBasement, "m²", "Nhân thêm hệ số 1.5 bao gồm đường dốc và giao thông"]);
  rows.push(["5. Diện tích đào một tầng hầm tối đa", result.maxBasementFootprint, "m²", "S_Đất x Mật độ hầm tối đa"]);
  rows.push(["6. Số tầng hầm tối thiểu lý thuyết", result.requiredBasementFloors, "Tầng", "Cần hầm để đủ bãi xe tĩnh"]);
  rows.push(["7. Khuyến nghị số tầng hầm thực tế", result.recommendedBasementFloors, "Tầng", "Phương án móng kinh tế hợp lý nhất"]);
  rows.push([]);

  // SECTION V
  rows.push(["V. AN TOÀN PHÒNG CHÁY CHỮA CHÁY (QCVN 06:2022/2023)"]);
  rows.push(["Hạng mục PCCC tháp", "Đánh giá kỹ thuật", "Đơn vị", "Tiêu chuẩn kỹ thuật"]);
  rows.push(["1. Chiều cao phòng cháy PCCC", result.pcccHeight, "m", "Đo từ sàn xe chữa cháy đến sàn tầng cao nhất"]);
  rows.push(["2. Quy mô GFA sàn tầng tháp", result.typicalFloorArea, "m²", "GFA một sàn tháp điển hình"]);
  rows.push(["3. Số lượng thang bộ thoát nạn bắt buộc", result.minEscapeStairs, "Thang bộ", "Yêu cầu an toàn phòng cháy"]);
  rows.push(["4. Khả năng thiết kế 1 thang ngoại lệ", result.singleStairAllowed ? "ĐỦ ĐIỀU KIỆN" : "KHÔNG ĐỦ CHỈ SỐ ngoại lệ 1 thang", "-", "Áp dụng cho quy tháp nhỏ"]);
  rows.push(["5. Cự ly hành lang cụt tối đa", result.maxDeadEndDistance, "m", "Từ cửa căn xa nhất đến thang bộ"]);
  rows.push(["6. Cự ly trung gian giữa hai thang", result.maxBetweenDistance, "m", "Băng dọc hành lang tháp"]);
  rows.push([]);

  // SECTION VI
  rows.push(["VI. NHU CẦU ĐẤT HẠ TẦNG XÃ HỘI (SOCIAL STRUCTURE INFRASTRUCTURE)"]);
  rows.push(["Phân khu hạ tầng xã hội", "Chỉ tiêu chiếm dụng", "Đơn vị", "Căn cứ phân tải dân cư"]);
  rows.push(["1. Tổng quỹ đất giáo dục liên cấp", result.requiredEduLand, "m²", "Nhu cầu trường học thâm nhập"]);
  rows.push(["- Quỹ đất mầm non học đường", result.requiredPreschoolLand, "m²", `${result.numPreschoolChildren} cháu nhỏ`]);
  rows.push(["- Quỹ đất tiểu học (Primary)", result.requiredPrimaryLand, "m²", `${result.numPrimaryStudents} học sinh`]);
  rows.push(["- Quỹ đất trung học cơ sở (THCS)", result.requiredSecondaryLand, "m²", `${result.numSecondaryStudents} học sinh`]);
  rows.push(["- Quỹ đất trung học phổ thông (THPT)", result.requiredHighSchoolLand, "m²", `${result.numHighSchoolStudents} học sinh`]);
  rows.push(["2. Quỹ đất y tế & hành chính hành chính", result.requiredGovLand, "m²", "Trạm y tế, ủy ban đơn vị ở"]);
  rows.push(["3. Quỹ đất cây xanh, tiểu cảnh đơn vị", result.requiredGreenLand, "m²", "Định mức m²/người sinh sống"]);
  rows.push(["4. Quỹ đất trung tâm văn hóa thể dục", result.requiredCulturalLand, "m²", "Nền thể chất công cộng"]);
  rows.push([]);

  // SECTION VII - SCENARIOS MATRIX (Ab Testing Data Grid)
  if (scenarios && scenarios.length > 0) {
    rows.push(["VII. MA TRẬN ĐỐI CHIẾU CÁC KỊCH BẢN THẨM ĐỊNH (SCENARIOS MATRIX)"]);
    
    // Scenario header row
    const compareHeader = ["Chỉ tiêu thẩm định so sánh"];
    scenarios.forEach(sc => {
      compareHeader.push(sc.name);
    });
    rows.push(compareHeader);

    // Matrix indicators
    const matrixSchema = [
      { key: "Diện tích khu đất S_đất", unit: "m²", extractor: (sc: any) => sc.input.landArea },
      { key: "Loại hình công trình", unit: "-", extractor: (sc: any) => sc.input.projectType === 'chung_cu' ? "Căn hộ thuần ở" : "Hỗn hợp" },
      { key: "Số tầng cao tháp", unit: "Tầng", extractor: (sc: any) => sc.input.towerFloors },
      { key: "Mật độ tháp đề xuất", unit: "%", extractor: (sc: any) => sc.input.towerDensityProposed },
      { key: "Hạn mức tháp tối đa QCVN", unit: "%", extractor: (sc: any) => sc.result.interpolatedMaxDensity },
      { key: "Tổng GFA xây dựng", unit: "m²", extractor: (sc: any) => Math.round(sc.result.totalGFA) },
      { key: "Diện tích thương phẩm NSA", unit: "m²", extractor: (sc: any) => Math.round(sc.result.totalNSA) },
      { key: "Doanh thu ước toán (đế + ở)", unit: "Tỷ VNĐ", extractor: (sc: any) => Math.round((sc.result.totalNSA * unitPrice) / 1000) },
      { key: "Tổng quy mô dân số", unit: "Người", extractor: (sc: any) => sc.result.totalPopulation },
      { key: "Số tầng hầm cần đào", unit: "Tầng hầm", extractor: (sc: any) => sc.result.recommendedBasementFloors },
      { key: "Số sảnh thang PCCC", unit: "Thang", extractor: (sc: any) => sc.result.minEscapeStairs },
    ];

    matrixSchema.forEach(m => {
      const rowItem = [`${m.key} (${m.unit})`];
      scenarios.forEach(sc => {
        rowItem.push(m.extractor(sc));
      });
      rows.push(rowItem);
    });
    rows.push([]);
  }

  // 4. Update core cell grids inside the targeted spreadsheet
  const writeRange = `'${sheetTitle}'!A1:Z${rows.length + 5}`;
  const writeResponse = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      values: rows,
    }),
  });

  if (!writeResponse.ok) {
    const errorText = await writeResponse.text();
    throw new Error(`Đã khởi tạo spreadsheet ID: ${spreadsheetId} thành công nhưng không thể viết dữ liệu: ${errorText}`);
  }

  // 5. Stylize dimensions and alignments through basic batchUpdate requests style
  // We'll format titles, column sizes, borders, etc. for extreme visual luxury.
  const formattingPayload = {
    requests: [
      // Auto-resize columns
      {
        autoResizeDimensions: {
          dimensions: {
            sheetId: sheetId,
            dimension: "COLUMNS",
            startIndex: 0,
            endIndex: scenarios.length > 0 ? (scenarios.length + 3) : 5,
          }
        }
      },
      // Give Column A extra width to look comfortable
      {
        updateDimensionProperties: {
          range: {
            sheetId: sheetId,
            dimension: "COLUMNS",
            startIndex: 0,
            endIndex: 1
          },
          properties: {
            pixelSize: 280
          },
          fields: "pixelSize"
        }
      },
      // Give Column B extra width
      {
        updateDimensionProperties: {
          range: {
            sheetId: sheetId,
            dimension: "COLUMNS",
            startIndex: 1,
            endIndex: 2
          },
          properties: {
            pixelSize: 140
          },
          fields: "pixelSize"
        }
      },
      // Apply beautiful styling to the title cell A1
      {
        repeatCell: {
          range: {
            sheetId: sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 3
          },
          cell: {
            userEnteredFormat: {
              textFormat: {
                fontSize: 14,
                bold: true,
                foregroundColor: { red: 0.05, green: 0.1, blue: 0.25 }
              }
            }
          },
          fields: "userEnteredFormat.textFormat"
        }
      }
    ]
  };

  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(formattingPayload),
  });

  // Return the shareable, fully authorized Google Sheets URL
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}
