import React from 'react';
import { AlertOctagon, HelpCircle, CheckCircle, ShieldAlert } from 'lucide-react';
import { ConflictWarning } from '../utils/qcvn';

interface ConflictCheckPanelProps {
  warnings: ConflictWarning[];
}

export const ConflictCheckPanel: React.FC<ConflictCheckPanelProps> = ({ warnings }) => {
  const hasConflicts = warnings.length > 0;

  return (
    <div className={`p-4 border-b transition-all ${hasConflicts ? 'bg-red-50/70 border-red-200' : 'bg-emerald-50/40 border-emerald-100'}`}>
      <div className="flex items-center justify-between gap-4 mb-3">
        <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
          {hasConflicts ? (
            <span className="text-[#c92a2a] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#e03131]" />
              Kiểm Tra Rào Cản Pháp Lý QCVN (Phát hiện {warnings.length} Xung Đột)
            </span>
          ) : (
            <span className="text-[#2b8a3e] flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-[#2b8a3e]" />
              Bộ Kiểm Pháp Lý QCVN: Đạt Yêu Cầu (Chưa Phát Hiện Xung Đột)
            </span>
          )}
        </h4>
        <span className={`text-[9px] font-mono font-extrabold uppercase px-2 py-0.5 border ${hasConflicts ? 'bg-red-100 text-[#c92a2a] border-red-200' : 'bg-emerald-100 text-[#2b8a3e] border-emerald-200'}`}>
          {hasConflicts ? 'RED FLAG DETECTED' : 'COMPLIANT'}
        </span>
      </div>

      {!hasConflicts ? (
        <p className="text-[11px] text-[#2b8a3e] leading-relaxed font-medium">
          ✓ Tất cả chỉ tiêu quy mô dân số, diện tích căn hộ trung bình và mật độ xây dựng khối tháp đều nằm trong khung pháp lý an toàn theo quy chuẩn quốc gia mới nhất. Bạn có thể sử dụng phương án này để lập thuyết minh tiền khả thi (FS).
        </p>
      ) : (
        <div className="space-y-2.5">
          {warnings.map((warn, index) => (
            <div 
              key={index} 
              className="bg-white border-l-4 border-[#e03131] border-y border-r border-red-200 p-3 shadow-xs flex flex-col md:flex-row gap-3 md:items-start justify-between"
            >
              <div className="flex items-start gap-2.5 max-w-3xl">
                <AlertOctagon className="w-4 h-4 text-[#e03131] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h5 className="text-[11px] font-extrabold text-[#c92a2a] uppercase tracking-wide">
                    {warn.title}
                  </h5>
                  <p className="text-[11px] text-[#495057] leading-relaxed font-medium">
                    {warn.message}
                  </p>
                  <p className="text-[9px] text-[#868e96] font-semibold uppercase flex items-center gap-1">
                    📖 Căn cứ pháp lý: <span className="text-slate-700 underline">{warn.legalRef}</span>
                  </p>
                </div>
              </div>

              {/* Stat breakdown box */}
              <div className="flex shrink-0 gap-2 font-mono text-[10px] items-stretch self-start md:self-center mt-2 md:mt-0 bg-red-50/50 p-2 border border-red-100 rounded-sm">
                <div className="flex flex-col px-2.5 border-r border-red-100 text-center">
                  <span className="text-[8px] text-slate-500 uppercase font-semibold">Hiện tại</span>
                  <span className="text-xs font-bold text-[#c92a2a]">{warn.valueText}</span>
                </div>
                <div className="flex flex-col px-2.5 text-center">
                  <span className="text-[8px] text-slate-500 uppercase font-semibold">Ngưỡng Quản Lý</span>
                  <span className="text-xs font-bold text-slate-700">{warn.limitText}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
