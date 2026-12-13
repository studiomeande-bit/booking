/* ⚠️ 생성 파일 — 직접 수정 금지.
 * 정본: appscript/Code.gs. 재생성: node scripts/build-board-api.mjs
 * 생성 시각: 2026-12-13T20:35:33.992Z
 * 포함 함수 107개 / 상수 29개. 라우팅·인증·시트 해석은 Shim.gs 에 있다. */
const CONFIG = {
  APP_TITLE: 'Studio mean',
  TIMEZONE: 'Europe/Berlin',
  DB_NAME: 'Studio mean 예약 DB',
  BOOKING_SHEET: '예약장부',
  WALKIN_SHEET: '워크인접수',
  SETTINGS_SHEET: '설정',
  PRODUCTS_SHEET: '상품설정',
  PRINT_SHEET: '인화주문',
  INVOICE_SHEET: '인보이스',
  MESSAGE_LOG_SHEET: '메일로그',
  AUTOMATION_LOG_SHEET: '자동화로그',
  LEAD_SHEET: '문의리드',
  CONSULTATION_SHEET: '상담장부',
  SETTLEMENT_SHEET: '결제대조',
  TRAVEL_SHEET: '출장장부',
  MARKETING_SHEET: '마케팅게시스케줄',
  INSTA_REVIEW_SHEET: '인스타검수',
  CASH_SHEET: '현금장부',
  THREAD_SHEET: '문의스레드',
  PARTNER_SHEET: '협력업체',
  PARTNER_CLICK_SHEET: '협력업체클릭',
  SITE_EVENT_SHEET: '사이트집계',
  INVOICE_FOLDER_NAME: 'Studio mean Invoices',
  QUOTE_SHEET: '견적서',
  QUOTE_FOLDER_NAME: 'Studio mean Angebote',
  GUTSCHEIN_SHEET: '굿샤인',
  GUTSCHEIN_FOLDER_NAME: 'Studio mean Gutscheine',
  GUTSCHEIN_VALID_MONTHS: 36,
  QUOTE_VALID_DAYS: 30,
  QUOTE_VAT_RATE: 0.19,
  EXPENSE_SHEET: '지출장부',
  ADMIN_EMAIL: 'studio.mean.de@gmail.com',
  MAIN_CALENDAR_ID: 'studio.mean.de@gmail.com',
  ADMIN_SESSION_TTL_SEC: 60 * 60 * 8,
  ACTION_LINK_TTL_SEC: 60 * 60 * 24 * 14,
  PRODUCTS_CACHE_TTL_SEC: 3600,
  UNAVAIL_CACHE_TTL_SEC: 1800,
  SLOTS_CACHE_TTL_SEC: 1800,
  MIN_BOOKING_NOTICE_MIN: 180,
  BUFFER_OUTDOOR_MIN: 60,
  BUFFER_STUDIO_MIN: 15,
  BUFFER_PASSPORT_MIN: 0,
  OUTDOOR_TITLE_KEYWORDS: ['야외','스냅','웨딩','결혼식','암트','행사','이벤트','snap','Snap','wedding','Wedding','outdoor','Outdoor','event','Event','Standesamt','civil','Civil'],
  BOOKING_HEADERS: ['예약일시','상태','고객명','연락처','이메일','언어','촬영종류','상품','옵션','인원','총결제액','계약금','잔금','결제수단','분위기','요청사항','캘린더ID','계약금수단','추가항목','재방문','잔금입금일','GDPR동의','마케팅동의','동의시각','변경요청','AI동의','고객주소','촬영후감사메일발송일시','돌촬영추천메일발송일시','계약금입금여부','계약금입금일','계약금입금금액','잔금결제여부','잔금결제금액','Lexware결제상태','Lexware동기화일시','확정일시','입금경고일시','자동취소일시','입금자명','사업자송장필요','사업자명','사업자주소','사업자VAT번호','사업자송장이메일','사업자송장참조','굿샤인코드','굿샤인차감금액','적용전총액','적용후총액','굿샤인적용일시','굿샤인적용방식','추천시간상태','확정처리모드','빠른확정가능','인접예약거리분','추천기준예약','수동확인필요','contract_terms_version','contract_terms_accepted','privacy_terms_accepted','accepted_at','accepted_language','selected_service','shooting_date','shooting_time','shooting_location','total_price_brutto','deposit_price_brutto','balance_price_brutto','프로필나이','가족구성','결제연결유형','결제연결그룹','결제연결행','결제분할내역','결제메모','예약유형','기념일추천메일발송일시','환불내역JSON','환불누계금액','추가일정JSON','샘플링크','샘플발송일시','부가세모드','early_start_requested','캘린더동기화일시'],
  WALKIN_HEADERS: ['접수일시','상태','고객명','연락처','이메일','언어','서비스분류','서비스표시명','고객주소','입금자명','아기이름','요청사항','GDPR동의','AI동의','마케팅동의','사업자송장필요','사업자명','사업자주소','사업자VAT번호','사업자송장이메일','사업자송장참조','접수경로','연결예약행','관리메모','예약내용','촬영장소','희망일정','보안검증'],
  /* ⚠ 새 열은 **맨 뒤**에만 붙인다. 중간 삽입 금지 — 레거시 판정이 colMap['매출날짜']===1 로
     헤더 위치를 보고, 읽기는 헤더 이름 기반 colMap 이라 뒤에 붙는 건 안전하다.
     뒤 6개는 대형 외주(월아트) 추적용 — Phase 2 make-vs-buy 리포트의 원천 데이터다(2026-09-10). */
  PRINT_HEADERS: ['주문일시','고객명','연락처','인화항목','보정항목','총수량','금액','결제수단','메모','상태','매출날짜',
                  '외주업체','랩매입_총액','랩매입_인화분','규격_cm','액자포함','발주일','입고일'],
  EXPENSE_HEADERS: ['지출일','거래처','카테고리','설명','총액(Brutto)','순액(Netto)','부가세(Vorsteuer)','결제수단','메모','증빙링크','상태','회계분류','LexwareVoucherId','LexwareSyncStatus','LexwareSyncedAt'],
  TARGET_CALENDAR_NAMES: ['사진촬영 일정'],
  // '스케쥴/스케줄' 두 표기 모두 — 이름 정확일치로 매칭하므로 한 글자 다르면 개인 일정이 슬롯을 못 막는다
  PERSONAL_CALENDAR_NAMES: ['여보랑나랑', '태웅 개인스케줄', '태웅 개인스케쥴']
};

const BOOKING_COL=CONFIG.BOOKING_HEADERS.reduce((acc,h,i)=>{acc[h]=i;return acc;},{});

const WALKIN_COL=CONFIG.WALKIN_HEADERS.reduce((acc,h,i)=>{acc[h]=i;return acc;},{});

const BOOKING_STATUS_CANCELLED = '취소됨';

const DEFAULT_BOOKING_HOURS = {
  weekday: '09:30-13:00,15:30-18:00',   // 2026-08-17 사장님 변경 (구: 09:30-11:30,15:00-17:30)
  saturday: '09:00-16:00'
};

const MORNING_BLOCK_CUTOFF_MIN = 13 * 60;   // morning_block_ranges 의 '오전' 경계 = 13:00 (평일 오전 세션의 끝)

const DAY_CHARS_ = '일월화수목금토';        // getDay() 인덱스와 일치 — 요일 조건 표기용

const WEEKDAY_MORNING_END_MIN = 13 * 60;

const SELECT_PICKUP_EVENT_PREFIX = '[픽업]';

const STUDIO_ADDRESS = 'Holzweg-passage 3, 61440 Oberursel';

const DATE_SETTING_KEYS=['event_start','event_end','promo_start','promo_end','deposit_hold_from','deposit_hold_until'];

let SETTINGS_MAP_CACHE = null;

function normalizeBookingStatus_(status){
  return String(status||'').trim();
}

function isBookingCancelledStatus_(status){
  const s=normalizeBookingStatus_(status);
  return s===BOOKING_STATUS_CANCELLED || s==='자동취소';
}

function getPrintSheetColMap_(sh) {
  const headers = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), CONFIG.PRINT_HEADERS.length)).getValues()[0] || [];
  const map = {};
  headers.forEach((h, i) => { if (h) map[String(h).trim()] = i; });
  return map;
}

function isPrintRowUnpaid_(normalized){
  const pm=String((normalized&&normalized.payMethod)||'').trim();
  if(!pm) return false;
  return /미결제|unpaid|offen/i.test(pm);
}

function printRowPayRequestedAt_(memo){
  const s=String(memo||'');
  const re=/\[결제요청(해제)?\]\s*(\d{4}-\d{2}-\d{2})?/g;
  let m,last=null;
  while((m=re.exec(s))) last=m;
  if(!last||last[1]) return '';
  return last[2]||'';
}

function normalizePrintRow_(row, rowIdx, colMap) {
  const hasLegacyHeader =
    colMap['매출날짜'] === 1 &&
    row[colMap['매출날짜']] &&
    !String(row[colMap['매출날짜']]).match(/^\d{4}-\d{2}-\d{2}/);

  if (hasLegacyHeader) {
    const legacyItems = String(row[4] || '').trim();
    const legacyRetouch = String(row[5] || '').trim();
    const legacyMemo = String(row[9] || '').trim();
    return {
      rowIdx,
      dateStr: parseDateSafe_(row[0]).str,
      salesDate: parseDateSafe_(row[1]).str.slice(0,10),
      name: String(row[2] || ''),
      phone: String(row[3] || ''),
      items: legacyItems || (legacyMemo && !/셀렉:/i.test(legacyMemo) ? legacyMemo : ''),
      retouchItems: legacyRetouch,
      qty: Number(row[6] || 0) || 0,
      total: Number(row[7] || 0) || 0,
      payMethod: String(row[8] || ''),
      memo: String(row[9] || ''),
      status: String(row[10] || '완료')
    };
  }

  const itemText = String(row[colMap['인화항목']] || '').trim();
  const retouchText = String(row[colMap['보정항목']] || '').trim();
  const memoText = String(row[colMap['메모']] || '').trim();
  return {
    rowIdx,
    dateStr: parseDateSafe_(row[colMap['주문일시']] || '').str,
    salesDate: String(row[colMap['매출날짜']] || '').trim(),
    name: String(row[colMap['고객명']] || ''),
    phone: String(row[colMap['연락처']] || ''),
    items: itemText || (memoText && !/셀렉:/i.test(memoText) ? memoText : ''),
    retouchItems: retouchText,
    qty: Number(row[colMap['총수량']] || 0) || 0,
    total: Number(row[colMap['금액']] || 0) || 0,
    payMethod: String(row[colMap['결제수단']] || ''),
    memo: String(row[colMap['메모']] || ''),
    status: String(row[colMap['상태']] || '완료')
  };
}

function getDbSheet() { return ensureSheets_().bookingSheet; }

function _inqDigits_(v){ return String(v==null?'':v).replace(/[^0-9]/g,''); }

function _inqPhoneKey_(v){
  const d=_inqDigits_(v);
  const k=d.length>=8 ? d.slice(-9) : '';
  return /^0+$/.test(k) ? '' : k;   // MRT 자리표시 '+49 000 000000' 이 모든 MRT 고객을 한 사람으로 합치던 구멍(감사 2026-09-20)
}

function _inqEmailKey_(v){
  const e=String(v==null?'':v).trim().toLowerCase();
  return e.indexOf('@')>0 ? e : '';
}

function _dashboardPrepLines_(memo){
  const raw=String(memo||'').trim();
  if(!raw) return [];
  const out=[];
  const bg=[];
  const tokens=raw.match(/\[[^\]]+\]/g)||[];
  tokens.forEach(function(t){
    const inner=t.slice(1,-1).trim();
    const sep=inner.indexOf(':');
    if(sep<0){ out.push(inner); return; }
    const key=inner.slice(0,sep).trim(), val=inner.slice(sep+1).trim();
    if(/^배경\d*$/.test(key)){ bg.push(val); return; }
    out.push(key+' '+val);
  });
  if(bg.length) out.unshift('배경 '+bg.join('·'));
  // 토큰 밖의 자유 서술(예: 아이 이름)도 남긴다
  const freeText=raw.replace(/\[[^\]]+\]/g,' ').replace(/\s+/g,' ').trim();
  if(freeText) out.push(freeText);
  return out;
}

const DAY_OPS_PREFIX_='dayops_';

const DAY_OPS_SHEET_NAME_='당일운영';

function _dayOpsKey_(dateStr){ return DAY_OPS_PREFIX_+String(dateStr||'').slice(0,10); }

function _dayOpsSheet_(create){
  const ss=ensureSheets_().ss;
  let sh=ss.getSheetByName(DAY_OPS_SHEET_NAME_);
  if(!sh&&create){
    sh=ss.insertSheet(DAY_OPS_SHEET_NAME_);
    sh.appendRow(['날짜','JSON']);
    sh.setFrozenRows(1);
    try{ sh.hideSheet(); }catch(e){}
  }
  return sh||null;
}

function _dayOpsCellDate_(v){ return parseDateSafe_(v).str.slice(0,10); }

function readDayOps_(dateStr){
  const d=String(dateStr||'').slice(0,10);
  try{
    const sh=_dayOpsSheet_(false);
    if(sh&&sh.getLastRow()>1){
      const rows=sh.getRange(2,1,sh.getLastRow()-1,2).getValues();
      /* 같은 날짜 행이 여러 개면(비교 결함 시절의 append 잔재) 오래된 것부터 병합 —
         갈라져 저장된 시작/종료 기록이 여기서 다시 합쳐진다. 새 행이 이긴다. */
      let merged=null;
      for(let i=0;i<rows.length;i++){
        if(_dayOpsCellDate_(rows[i][0])!==d) continue;
        let o=null;
        try{ o=JSON.parse(String(rows[i][1]||'{}')); }catch(e){ continue; }
        if(!o||typeof o!=='object') continue;
        if(!merged) merged={};
        Object.keys(o).forEach(function(k){ merged[k]=Object.assign(merged[k]||{},o[k]); });
      }
      if(merged) return merged;
    }
  }catch(e){}
  // 레거시 폴백 — 이전 배포에서 속성에 남은 오늘치가 사라지면 안 된다
  try{
    const raw=PropertiesService.getScriptProperties().getProperty(_dayOpsKey_(d));
    if(!raw) return {};
    const o=JSON.parse(raw);
    return (o&&typeof o==='object')?o:{};
  }catch(e){ return {}; }
}

function _hmToMin_(hm){
  const m=String(hm||'').match(/^(\d{1,2}):(\d{2})$/);
  if(!m) return null;
  return parseInt(m[1],10)*60+parseInt(m[2],10);
}

function _minToHm_(v){
  if(v==null) return '';
  const x=((v%1440)+1440)%1440;
  return String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0');
}

const TODAY_BOARD_CACHE_SEC_=15;

function _todayBoardCacheKey_(d){ return 'todayboard_'+String(d||'').slice(0,10); }

function buildTodayBoardCached_(dateStr){
  const today=String(dateStr||'').match(/^\d{4}-\d{2}-\d{2}$/)
    ? dateStr : Utilities.formatDate(new Date(),CONFIG.TIMEZONE,'yyyy-MM-dd');
  const cache=CacheService.getScriptCache();
  const key=_todayBoardCacheKey_(today);
  try{
    const hit=cache.get(key);
    if(hit){ const o=JSON.parse(hit); o._cached=true; return o; }
  }catch(e){}
  const out=buildTodayBoard_(today);
  try{ cache.put(key,JSON.stringify(out),TODAY_BOARD_CACHE_SEC_); }catch(e){}
  return out;
}

function readPrepByBookingRow_(rowIndexes){
  const want={};
  (rowIndexes||[]).forEach(function(r){ want[String(r)]=null; });
  try{
    const ss=ensureSheets_().ss;
    const sh=ss.getSheetByName(PREP_SHEET_NAME);
    if(!sh||sh.getLastRow()<2) return want;
    const rows=sh.getRange(2,1,sh.getLastRow()-1,PREP_HEADERS.length).getValues();
    // 같은 예약에 여러 번 제출될 수 있어 마지막 것이 이긴다
    rows.forEach(function(r){
      const key=String(parseInt(r[PREP_COL['예약장부행']],10)||0);
      if(!(key in want)) return;
      want[key]={
        submittedAt:String(parseDateSafe_(r[PREP_COL['제출일시']]).str||'').slice(0,16),
        updatedAt:String(parseDateSafe_(r[PREP_COL['수정일시']]).str||'').slice(0,16),
        summary:String(r[PREP_COL['요약']]||'').trim(),
        refLinks:String(r[PREP_COL['참고링크']]||'')
          .split(/[\s,]+/).map(function(x){return x.trim();})
          .filter(function(x){return /^https?:\/\//i.test(x);}).slice(0,8)
      };
    });
  }catch(e){ Logger.log('prep lookup skipped: '+e.message); }
  return want;
}

function _selectPrintLinesForBoard_(raw){
  let arr=[];
  try{ arr=JSON.parse(String(raw||'[]')); }catch(e){ return []; }
  if(!Array.isArray(arr)) return [];
  const groups={},order=[];
  arr.forEach(function(p){
    if(!p||typeof p!=='object') return;
    const label=String(p.label||p.printId||'인화').trim();
    const finish=String(p.finish||'').trim();
    const key=label+'|'+finish;
    if(!groups[key]){ groups[key]={label:label,finish:finish,qty:0,inc:0,nums:[],notes:[]}; order.push(key); }
    const g=groups[key];
    const q=Number(p.qty||p.quantity||1)||1;
    g.qty+=q;
    if(p.included) g.inc+=q;
    const n=String(p.photoNum||'').trim();
    if(n&&n!=='-'&&g.nums.indexOf(n)<0) g.nums.push(n);
    const note=String(p.note||'').trim();
    if(note&&g.notes.indexOf(note)<0) g.notes.push(note);
  });
  return order.map(function(k){
    const g=groups[k];
    const split=!g.inc?'':(g.inc>=g.qty?' (포함)':' (포함 '+g.inc+' · 추가 '+(g.qty-g.inc)+')');
    // finish 는 제출 정규화값 full|border (26134행) — 인화 설정 그대로 읽히게 한국어로
    const fin={full:'여백 없음',border:'흰 테두리'}[g.finish]||g.finish;
    return g.label+(fin?' · '+fin:'')+' × '+g.qty+split
      +(g.nums.length?' — '+g.nums.join(', '):'')
      +(g.notes.length?' · 요청: '+g.notes.join(' / '):'');
  });
}

function _readSelectRowsForBoard_(){
  const sh=ensureSheets_().ss.getSheetByName(SELECT_SHEET_NAME);
  if(!sh) return [];
  const last=sh.getLastRow();
  return last<2?[]:sh.getRange(2,1,last-1,sh.getLastColumn()).getValues();
}

function _boardReadCtx_(bookRows){
  let sel=null,enrich=null;
  return {
    bookRows:bookRows,
    selRows:function(){ if(sel===null) sel=_readSelectRowsForBoard_(); return sel; },
    enrich:function(){ if(!enrich) enrich=_selectPayContextReader_(bookRows); return enrich; }
  };
}

function readPickupsForDate_(dateStr,ctx){
  const out=[];
  try{
    const rows=ctx?ctx.selRows():_readSelectRowsForBoard_();
    rows.forEach(function(r,i){
      const at=String(parseDateSafe_(r[SELECT_COL['픽업일시']]).str||'');
      if(at.slice(0,10)!==dateStr) return;
      const doneAt=String(parseDateSafe_(r[SELECT_COL['수령완료일시']]).str||'').slice(0,16);
      out.push({
        selectRowIndex:i+2,
        bookingRowIndex:parseInt(r[SELECT_COL['예약장부행']],10)||0,
        sessionId:String(r[SELECT_COL['세션ID']]||''),   // 앱에서 수령완료(select-handover-done) 처리용
        time:at.slice(11,16),
        name:String(r[SELECT_COL['고객명']]||''),
        product:String(r[SELECT_COL['상품']]||''),
        method:String(r[SELECT_COL['수령방식']]||''),
        status:String(r[SELECT_COL['상태']]||''),
        doneAt:doneAt,
        done:!!doneAt,
        printLines:_selectPrintLinesForBoard_(r[SELECT_COL['추가인화']])
      });
    });
    if(out.length){ const enrich=ctx?ctx.enrich():_selectPayContextReader_(); out.forEach(enrich); }
    out.sort(function(a,b){return String(a.time).localeCompare(String(b.time));});
  }catch(e){ Logger.log('pickup lookup skipped: '+e.message); }
  return out;
}

function _selectPayContextReader_(bookRows){
  const ss=ensureSheets_().ss;
  const bkSh=getDbSheet();
  let printSh=null;
  try{ printSh=ensureSheets_().printSheet||ss.getSheetByName(CONFIG.PRINT_SHEET); }catch(e){}
  let printData=null,pMap=null;
  const loadPrint_=function(){
    if(printData!==null||!printSh) return;
    try{ pMap=getPrintSheetColMap_(printSh); printData=printSh.getDataRange().getValues(); }
    catch(e){ printData=[]; Logger.log('select pay ctx print read skipped: '+e.message); }
  };
  return function(p){
    p.balanceDue=0;p.balancePaid=false;p.payMethod='';p.mrt=false;
    p.extraDue=0;p.extraPayMethod='';p.payRequestedAt='';
    // 잔금 컨텍스트(예약행) — 실패해도 추가금 읽기는 계속한다(별도 try)
    try{
      if(p.bookingRowIndex>1){
        const row=bookRows?bookRows[p.bookingRowIndex-2]
          :bkSh.getRange(p.bookingRowIndex,1,1,CONFIG.BOOKING_HEADERS.length).getValues()[0];
        if(row&&row[BOOKING_COL['고객명']]&&!isBookingCancelledStatus_(String(row[BOOKING_COL['상태']]||''))){
          const pm=String(row[BOOKING_COL['결제수단']]||'').trim();
          p.payMethod=pm;
          p.mrt=pm==='마이리얼트립'||String(row[BOOKING_COL['촬영종류']]||'').trim()==='마이리얼트립';
          const pmUnpaid=(pm===''||/미결제|unpaid|offen/i.test(pm));
          p.balancePaid=String(row[BOOKING_COL['잔금결제여부']]||'').trim()==='Y'||!pmUnpaid;
          const bal=roundCurrency_(parseMoneyValue_(row[BOOKING_COL['잔금']]));
          if(!p.balancePaid&&!p.mrt&&bal>0.005) p.balanceDue=bal;
        }
      }
    }catch(e){ Logger.log('select balance ctx skipped(row '+p.bookingRowIndex+'): '+e.message); }
    // 추가금 컨텍스트(인화주문)
    try{
      if(p.sessionId){
        loadPrint_();
        if(printData&&printData.length>1&&pMap&&pMap['메모']!==undefined){
          const sid=p.sessionId;
          for(let i=1;i<printData.length;i++){
            const tag=selectPrintMemoTag_(printData[i][pMap['메모']]);
            if(!tag||(tag!==sid&&tag!==sid.slice(0,8))) continue;
            const n=normalizePrintRow_(printData[i],i+1,pMap);
            p.payRequestedAt=printRowPayRequestedAt_(n.memo);
            const amt=roundCurrency_(Number(n.total)||0);
            if(amt>0.005&&!/취소|환불|cancel/i.test(String(n.status||''))){
              if(isPrintRowUnpaid_(n)) p.extraDue=amt;
              else p.extraPayMethod=String(n.payMethod||'').trim();
            }
            break;
          }
        }
      }
    }catch(e){ Logger.log('select extra ctx skipped('+p.sessionId+'): '+e.message); }
  };
}

function readTodayWalkins_(dateStr){
  const out=[];
  try{
    const ss=ensureSheets_().ss;
    const sh=ss.getSheetByName(CONFIG.WALKIN_SHEET);
    if(!sh||sh.getLastRow()<2) return out;
    const rows=sh.getRange(2,1,sh.getLastRow()-1,sh.getLastColumn()).getValues();
    rows.forEach(function(r,i){
      const at=String(parseDateSafe_(r[WALKIN_COL['접수일시']]).str||'');
      if(at.slice(0,10)!==dateStr) return;
      const st=String(r[WALKIN_COL['상태']]||'').trim()||'신규';
      if(st==='예약등록'||st==='처리완료'||st==='취소') return;
      out.push({
        rowIndex:i+2,
        time:at.slice(11,16),
        name:String(r[WALKIN_COL['고객명']]||'').trim(),
        phone:String(r[WALKIN_COL['연락처']]||'').trim(),
        email:String(r[WALKIN_COL['이메일']]||'').trim(),
        service:String(r[WALKIN_COL['서비스표시명']]||r[WALKIN_COL['서비스분류']]||'').trim(),
        status:st,
        memo:String(r[WALKIN_COL['요청사항']]||'').trim().slice(0,120)
      });
    });
    out.sort(function(a,b){return String(a.time).localeCompare(String(b.time));});
  }catch(e){ Logger.log('walkin queue skipped: '+e.message); }
  return out;
}

function readShipQueue_(ctx){
  const out=[];
  try{
    const rows=ctx?ctx.selRows():_readSelectRowsForBoard_();
    let bookStatus=[];
    if(ctx) bookStatus=ctx.bookRows.map(function(r){ return [r[BOOKING_COL['상태']]]; });
    else try{
      const bSh=getDbSheet(),bLast=bSh.getLastRow();
      if(bLast>1) bookStatus=bSh.getRange(2,BOOKING_COL['상태']+1,bLast-1,1).getValues();
    }catch(e){}
    rows.forEach(function(r,i){
      if(!r[0]) return;
      if(String(r[SELECT_COL['수령방식']]||'').trim()!=='mail') return;
      if(!String(r[SELECT_COL['제출일시']]||'').trim()) return;
      if(!isSelectHandoverOpen_(r)) return;
      const st=String(r[SELECT_COL['상태']]||'').trim();
      if(st==='우편발송'||isSelectFinalLockedStatus_(st)) return;
      const bri=parseInt(r[SELECT_COL['예약장부행']],10)||0;
      if(bri>=2&&bookStatus[bri-2]&&String(bookStatus[bri-2][0]||'').trim()==='취소됨') return;
      const printDoneAt=SELECT_COL['출력완료일시']!=null?String(parseDateSafe_(r[SELECT_COL['출력완료일시']]).str||'').slice(0,16):'';
      out.push({
        selectRowIndex:i+2,
        bookingRowIndex:bri,
        sessionId:String(r[SELECT_COL['세션ID']]||''),
        name:String(r[SELECT_COL['고객명']]||''),
        product:String(r[SELECT_COL['상품']]||''),
        status:st,
        printed:!!printDoneAt||st==='출력',
        printDoneAt:printDoneAt,
        submittedAt:String(parseDateSafe_(r[SELECT_COL['제출일시']]).str||'').slice(0,10),
        mailAddress:String(r[SELECT_COL['우편주소']]||'').trim(),
        printLines:_selectPrintLinesForBoard_(r[SELECT_COL['추가인화']]),
        printedCount:SELECT_COL['출력완료매수']!=null?(parseInt(r[SELECT_COL['출력완료매수']],10)||0):0
      });
    });
    if(out.length){
      const enrich=ctx?ctx.enrich():_selectPayContextReader_();
      out.forEach(function(p){
        enrich(p);
        const due=roundCurrency_((p.balanceDue||0)+(p.extraDue||0));
        p.stage=!p.printed?'출력대기':(due>0?(p.payRequestedAt?'입금대기':'결제요청대기'):'발송가능');
      });
      const order={'발송가능':0,'입금대기':1,'결제요청대기':2,'출력대기':3};
      out.sort(function(a,b){
        return (order[a.stage]-order[b.stage])||String(a.submittedAt).localeCompare(String(b.submittedAt));
      });
    }
  }catch(e){ Logger.log('ship queue skipped: '+e.message); }
  return out;
}

const LEGACY_VISIT_SHEET_NAME_='과거방문';

const LEGACY_VISIT_HEADERS_=['방문일','고객명','상품메모','출처'];

function readLegacyVisitsByName_(){
  const out={};
  try{
    const sh=ensureSheets_().ss.getSheetByName(LEGACY_VISIT_SHEET_NAME_);
    if(!sh||sh.getLastRow()<2) return out;
    sh.getRange(2,1,sh.getLastRow()-1,LEGACY_VISIT_HEADERS_.length).getValues().forEach(function(r){
      const key=normalizeReturnName_(r[1]);
      const date=String(parseDateSafe_(r[0]).str||'').slice(0,10);
      if(!key||!date) return;
      (out[key]||(out[key]=[])).push({date:date,product:String(r[2]||'').trim()});
    });
  }catch(e){ Logger.log('legacy visits read skipped: '+e.message); }
  return out;
}

function _customerKeyForRow_(row){
  const p=_inqPhoneKey_(row[BOOKING_COL['연락처']]);
  if(p) return 'p:'+p;
  const e=_inqEmailKey_(row[BOOKING_COL['이메일']]);
  if(e) return 'e:'+e;
  const n=normalizeReturnName_(row[BOOKING_COL['고객명']]);
  return n?('n:'+n):'';
}

function buildTodayBoard_(dateStr){
  const _t0=Date.now(); const _t={};
  const tz=CONFIG.TIMEZONE;
  const now=new Date();
  const today=String(dateStr||'').match(/^\d{4}-\d{2}-\d{2}$/)
    ? dateStr : Utilities.formatDate(now,tz,'yyyy-MM-dd');
  const sh=getDbSheet();               _t.getDbSheet=Date.now()-_t0;
  const last=sh.getLastRow();          _t.getLastRow=Date.now()-_t0;
  const rows=last>1?sh.getRange(2,1,last-1,CONFIG.BOOKING_HEADERS.length).getValues():[];
  _t.readRows=Date.now()-_t0; _t.rowCount=rows.length;
  const dayOps=readDayOps_(today);     _t.dayOps=Date.now()-_t0;
  /* 방문 이력 인덱스 — 오늘 카드마다 "첫 방문인지, 몇 번째인지, 전엔 뭘 찍었는지"를 붙인다.
     같은 rows 배열을 한 번 더 접을 뿐이라 비용은 무시할 수준(수백 행). */
  const custHist={};
  rows.forEach(function(row,idx){
    if(isBookingCancelledStatus_(String(row[BOOKING_COL['상태']]||''))) return;
    const key=_customerKeyForRow_(row);
    if(!key) return;
    (custHist[key]||(custHist[key]=[])).push({
      date:String(parseDateSafe_(row[BOOKING_COL['예약일시']]).str||'').slice(0,10),
      product:String(row[BOOKING_COL['상품']]||'').trim(),
      rowIndex:idx+2});
  });
  // 과거방문(pre-ERP 백필) — 이름 매칭으로 오늘 고객의 재방문 횟수에 합산 (3회차 혜택 판정)
  const legacyByName=readLegacyVisitsByName_();
  /* 이름 합집합 인덱스 — 같은 고객이 예약마다 다른 전화/이메일을 써서 신원이 쪼개진 경우
     (실측: 김지훈 3분신) 혜택 판정이 어긋난다. 키 기반과 이름 기반을 rowIndex로 합쳐 센다. */
  const custHistByName={};
  rows.forEach(function(row,idx){
    if(isBookingCancelledStatus_(String(row[BOOKING_COL['상태']]||''))) return;
    const nm=normalizeReturnName_(row[BOOKING_COL['고객명']]);
    if(!nm) return;
    (custHistByName[nm]||(custHistByName[nm]=[])).push({
      date:String(parseDateSafe_(row[BOOKING_COL['예약일시']]).str||'').slice(0,10),
      product:String(row[BOOKING_COL['상품']]||'').trim(),
      rowIndex:idx+2});
  });
  _t.custIndex=Date.now()-_t0;
  const shoots=[];
  rows.forEach(function(row,idx){
    const status=String(row[BOOKING_COL['상태']]||'').trim();
    if(isBookingCancelledStatus_(status)) return;
    const dt=String(parseDateSafe_(row[BOOKING_COL['예약일시']]).str||'');
    if(dt.slice(0,10)!==today) return;
    const hhmm=dt.slice(11,16);
    const depositPaid=String(row[BOOKING_COL['계약금입금여부']]||'').trim()==='Y';
    const balance=roundCurrency_(parseMoneyValue_(row[BOOKING_COL['잔금']]));
    const payMethod=String(row[BOOKING_COL['결제수단']]||'').trim();
    const balancePaid=String(row[BOOKING_COL['잔금결제여부']]||'').trim()==='Y';
    const partialPaid=balancePaid?0:roundCurrency_(parseMoneyValue_(row[BOOKING_COL['잔금결제금액']]));   // 부분수납 누적(플래그 없음)
    shoots.push({
      rowIndex:idx+2,
      time:hhmm||'--:--',
      timeUnset:(!hhmm||hhmm==='00:00'),
      durationMin:getBookingDurationMinFromRow_(row,60),
      name:String(row[BOOKING_COL['고객명']]||''),
      phone:String(row[BOOKING_COL['연락처']]||''),
      product:String(row[BOOKING_COL['상품']]||''),
      itemGroup:String(row[BOOKING_COL['촬영종류']]||''),
      people:String(row[BOOKING_COL['인원']]||''),
      location:parseBookingLocationFromRow_(row)||'',
      status:status,
      total:roundCurrency_(parseMoneyValue_(row[BOOKING_COL['총결제액']])),
      deposit:roundCurrency_(parseMoneyValue_(row[BOOKING_COL['계약금']])),
      depositPaid:depositPaid,
      balance:balance,
      payMethod:payMethod,
      /* 현장 수령액 = 잔금 + (계약금 미입금이면 계약금). 김혜수 사례(2026-08-29):
         [계약금예외]로 계약금 50 미입금·잔금 260 → 현장 수령은 310 인데 260 만 표시됐다.
         종전 코드는 (조건)?balance:balance 로 양쪽이 같은 자기모순이었다.
         잔금 확인(잔금결제여부 Y)이 끝났으면 0 — 잔금 셀은 수납 후에도 금액 그대로라, 이걸 안 보면
         이미 받은 건에 '잔금 수령' 버튼과 수납 예정액이 계속 남는다(2026-09-19 실측 3건). */
      dueOnSite:balancePaid?0:roundCurrency_(Math.max(0,balance-partialPaid)+(depositPaid?0:roundCurrency_(parseMoneyValue_(row[BOOKING_COL['계약금']])))),
      balancePartialPaid:partialPaid,
      /* 여권 1인당 국가(코드) — 보드 '국가 변경' 창이 사람별로 켜고 끈다(2026-10-06). 창구 등록(옵션 '국가 N개/인')은
         국가명이 기록돼 있지 않아 수만 맞는 자리표시(fromOption) — 화면이 그렇게 알린다. */
      passCountries:String(row[BOOKING_COL['촬영종류']]||'').trim()==='pass'
        ?resolvePassPersonCountriesForRow_(row,Math.max(1,parseInt(row[BOOKING_COL['인원']],10)||1),true):null,   // 상속 = 총액을 매긴 기준(국가 변경 액션과 같은 값 — 보드 생성기는 주석의 함수명도 따라가므로 이름을 적지 않는다)
      prep:_dashboardPrepLines_(row[BOOKING_COL['요청사항']]),
      loyaltyApplied:/\[3회차 ?혜택\]/.test(String(row[BOOKING_COL['요청사항']]||'')),
      extras:onsiteExtrasStateForRow_(row),   // 현장 추가옵션 버튼 상태(붙은 옵션·인원형 개수·백일/돌)   // 원탭 혜택 적용 여부(앱 버튼 숨김)
      /* 재방문 맥락 — prior = 오늘보다 앞선 비취소 예약 수. 0이면 첫 방문. */
      visitCount:(function(){
        const key=_customerKeyForRow_(row);
        const nm=normalizeReturnName_(row[BOOKING_COL['고객명']]);
        const seenRows={}; let n=0;
        ((key&&custHist[key])||[]).concat(custHistByName[nm]||[]).forEach(function(h){
          if(h.date>=today||seenRows[h.rowIndex]) return;
          seenRows[h.rowIndex]=true; n++;
        });
        n+=(legacyByName[nm]||[]).filter(function(v){return v.date<today;}).length;
        return n;
      })(),
      prevShoots:(function(){
        const key=_customerKeyForRow_(row);
        const nm=normalizeReturnName_(row[BOOKING_COL['고객명']]);
        const seenRows={}; const merged=[];
        ((key&&custHist[key])||[]).concat(custHistByName[nm]||[]).forEach(function(h){
          if(h.date>=today||seenRows[h.rowIndex]) return;
          seenRows[h.rowIndex]=true; merged.push(h);
        });
        (legacyByName[nm]||[]).forEach(function(v){ if(v.date<today) merged.push(v); });
        return merged
          .sort(function(a,b){return b.date<a.date?-1:1;})
          .slice(0,3)
          .map(function(h){return h.date.slice(2,7).replace('-','.')+' '+(h.product||'');});
      })(),
      // 당일 운영: 지연 분·실제 도착. 예약일시는 그대로 두고 표시만 밀린다
      delayMin:(function(){ const o=dayOps[String(idx+2)]; return o&&isFinite(o.delay)?Number(o.delay):0; })(),
      arrivedAt:(function(){ const o=dayOps[String(idx+2)]; return o&&o.arrived?String(o.arrived):''; })(),
      delayNote:(function(){ const o=dayOps[String(idx+2)]; return o&&o.note?String(o.note):''; })(),
      startedAt:(function(){ const o=dayOps[String(idx+2)]; return o&&o.started?String(o.started):''; })(),
      endedAt:(function(){ const o=dayOps[String(idx+2)]; return o&&o.ended?String(o.ended):''; })(),
      /* 이름을 누르면 뜨는 상세 보기용 (2026-08-26 사장님 요청).
         현장에서 확인하는 값이라 원문 메모까지 그대로 넘긴다 — 파싱된 칩만으론 놓치는 게 생긴다. */
      detail:{
        dateTime:dt,
        email:String(row[BOOKING_COL['이메일']]||''),
        bookingType:BOOKING_COL['예약유형']!=null?String(row[BOOKING_COL['예약유형']]||''):'',
        depositMethod:BOOKING_COL['계약금수단']!=null?String(row[BOOKING_COL['계약금수단']]||''):'',
        depositPaidAt:BOOKING_COL['계약금입금일']!=null?String(parseDateSafe_(row[BOOKING_COL['계약금입금일']]).str||'').slice(0,10):'',
        balancePaid:BOOKING_COL['잔금결제여부']!=null?String(row[BOOKING_COL['잔금결제여부']]||'').trim()==='Y':false,
        memoRaw:String(row[BOOKING_COL['요청사항']]||''),
        /* 예약 세부내역(추가항목)은 요청사항 원문과 내용이 겹쳐 중복이라 빼기로 했다(2026-08-27 사장님 지적).
           응답에서 가장 큰 덩어리이기도 해서 전송량도 함께 줄었다. 다시 필요하면 이 줄만 되살리면 된다. */
        confirmedAt:BOOKING_COL['확정일시']!=null?String(parseDateSafe_(row[BOOKING_COL['확정일시']]).str||'').slice(0,16):'',
        marketing:BOOKING_COL['마케팅동의']!=null?String(row[BOOKING_COL['마케팅동의']]||''):'',
        isReturn:BOOKING_COL['재방문']!=null?String(row[BOOKING_COL['재방문']]||'').trim()==='재방문':false
      }
    });
  });
  _t.scanRows=Date.now()-_t0;

  // 준비 설문 — 촬영 직전에 필요한 분위기·레퍼런스
  try{
    const prepMap=readPrepByBookingRow_(shoots.map(function(s){return s.rowIndex;}));
    shoots.forEach(function(s){ s.prepSurvey=prepMap[String(s.rowIndex)]||null; });
  }catch(e){ Logger.log('prep attach skipped: '+e.message); }
  _t.prep=Date.now()-_t0;

  shoots.sort(function(a,b){return String(a.time).localeCompare(String(b.time));});

  /* 지연을 반영한 '실제 시각'과 다음 촬영까지의 여유를 계산한다.
     여유가 음수면 겹친다 — 고객이 늦게 왔을 때 가장 먼저 알아야 하는 값이다. */
  shoots.forEach(function(s){
    const base=_hmToMin_(s.time);
    s.effStartMin=(base==null)?null:base+(s.delayMin||0);
    s.effTime=(s.effStartMin==null)?s.time:_minToHm_(s.effStartMin);
    s.effEndMin=(s.effStartMin==null)?null:s.effStartMin+(s.durationMin||60);
    s.effEndTime=(s.effEndMin==null)?'':_minToHm_(s.effEndMin);
    // 실제로 걸린 시간 — 시작·종료가 다 찍혔을 때만
    const a=_hmToMin_(s.startedAt), b=_hmToMin_(s.endedAt);
    s.actualMin=(a!=null&&b!=null&&b>=a)?(b-a):null;
  });
  for(let i=0;i<shoots.length;i++){
    const cur=shoots[i];
    let nxt=null;
    for(let j=i+1;j<shoots.length;j++){
      if(shoots[j].effStartMin!=null){ nxt=shoots[j]; break; }
    }
    // 키를 아예 빼면 안 된다 — 클라이언트(Swift)는 키 하나가 없어도 디코딩이 통째로 실패한다
    if(cur.effEndMin==null||!nxt){ cur.gapToNextMin=null; cur.overlapsNext=false; cur.nextName=''; continue; }
    cur.gapToNextMin=nxt.effStartMin-cur.effEndMin;
    cur.overlapsNext=cur.gapToNextMin<0;
    cur.nextName=nxt.name;
  }

  // 지금 시각 기준 다음 촬영
  const nowHm=Utilities.formatDate(now,tz,'HH:mm');
  let next=null;
  for(let i=0;i<shoots.length;i++){
    if(shoots[i].timeUnset) continue;
    // 지연이 반영된 실제 시각으로 판단한다 — 밀린 촬영을 '지났다'고 세면 안 된다
    if((shoots[i].effTime||shoots[i].time)>=nowHm){ next=shoots[i]; break; }
  }
  const warnings=[];
  shoots.forEach(function(s){
    if(s.timeUnset) warnings.push(`${s.name}님 촬영 시간이 미정입니다`);
    if(!s.depositPaid&&s.deposit>0) warnings.push(`${s.name}님 계약금 ${formatEuroAmount_(s.deposit)}€ 미입금`);
    if(s.delayMin>0) warnings.push(`${s.name}님 ${s.delayMin}분 지연 — 실제 ${s.effTime} 시작`);
    if(s.overlapsNext) warnings.push(`${s.name}님 촬영이 다음(${s.nextName}님)과 ${Math.abs(s.gapToNextMin)}분 겹칩니다`);
  });
  // 픽업은 한 번만 읽는다 — 결제 컨텍스트(인화주문 스캔 포함)를 경고문용으로 중복 계산하지 않게
  const readCtx=_boardReadCtx_(rows);
  let pickupsToday=[];
  try{
    pickupsToday=readPickupsForDate_(today,readCtx);
    const pk=pickupsToday.filter(function(p){return !p.done;});
    if(pk.length) warnings.push(`오늘 픽업 ${pk.length}건 — ${pk.map(function(p){return p.time+' '+p.name;}).join(', ')}`);
  }catch(e){ pickupsToday=[]; }
  _t.pickups=Date.now()-_t0;
  // 워크인 접수 — 그날 현장 접수분(예약장부 전환 전)
  let walkins=[];
  try{
    walkins=readTodayWalkins_(today);
    if(walkins.length) warnings.push(`워크인 접수 ${walkins.length}건 — ${walkins.map(function(w){return w.name||'(이름없음)';}).join(', ')} · 예약장부 등록 대기`);
  }catch(e){ walkins=[]; }
  _t.walkins=Date.now()-_t0;
  // 우편발송 큐 — 날짜와 무관한 현재 백로그라 오늘 보드에만
  let shipQueue=[];
  if(today===Utilities.formatDate(now,tz,'yyyy-MM-dd')){
    try{
      shipQueue=readShipQueue_(readCtx);
      const ready=shipQueue.filter(function(q){return q.stage==='발송가능';});
      if(ready.length) warnings.push(`발송 가능 ${ready.length}건 — ${ready.map(function(q){return q.name;}).join(', ')}`);
    }catch(e){ shipQueue=[]; }
  }
  return {
    ok:true,
    date:today,
    weekday:['일','월','화','수','목','금','토'][new Date(today+'T12:00:00').getDay()],
    serverTime:Utilities.formatDate(now,tz,'yyyy-MM-dd HH:mm:ss'),
    count:shoots.length,
    dueTotal:shoots.reduce(function(a,s){return a+(s.dueOnSite!=null?s.dueOnSite:(s.balance||0));},0),
    next:next?{time:next.effTime||next.time,scheduled:next.time,name:next.name,
               product:next.product,delayMin:next.delayMin||0}:null,
    delayedCount:shoots.filter(function(s){return (s.delayMin||0)!==0;}).length,
    overlapCount:shoots.filter(function(s){return !!s.overlapsNext;}).length,
    shoots:shoots,
    pickups:pickupsToday,
    walkins:walkins,
    shipQueue:shipQueue,
    warnings:warnings,
    _timing:(function(){ _t.total=Date.now()-_t0; return _t; })()
  };
}

function getSettingsMap_() {
  if(SETTINGS_MAP_CACHE) return SETTINGS_MAP_CACHE;
  /* 셔틀(public-api, Shim 이 PUBLIC_API_READONLY_ 정의)만 CacheService 60초 — 요청마다 설정 시트를 읽던 100~150ms 를 뺀다(값은 전부 문자열이라
     JSON 왕복 무해). 메인은 저장 직후 재읽기(어드민 설정 저장)가 있어 그대로. 가용성 캐시 버전 cal_cache_ver 는 Shim getCalCacheVer_ 가
     이 맵을 거치지 않고 셀을 직접 읽어 지연 없음. */
  const cache=(typeof PUBLIC_API_READONLY_!=='undefined')?CacheService.getScriptCache():null;
  if(cache){ try{ const hit=cache.get('settings_map:v1'); if(hit){ SETTINGS_MAP_CACHE=JSON.parse(hit); return SETTINGS_MAP_CACHE; } }catch(e){} }
  const sh=ensureSheets_().settingsSheet,vals=sh.getDataRange().getValues(),map={};
  for(let i=1;i<vals.length;i++) if(vals[i][0]){
    const key=String(vals[i][0]).trim();
    map[key]=normalizeSettingCellValue_(key,vals[i][1]);
  }
  SETTINGS_MAP_CACHE=map;
  if(cache){ try{ cache.put('settings_map:v1',JSON.stringify(map),60); }catch(e){} }
  return map;
}

function normalizeSettingCellValue_(key,value){
  if(value===null||value===undefined) return '';
  if(Object.prototype.toString.call(value)==='[object Date]'){
    const pattern=DATE_SETTING_KEYS.indexOf(String(key))>=0?'yyyy-MM-dd':'yyyy-MM-dd HH:mm';
    return Utilities.formatDate(value,CONFIG.TIMEZONE,pattern);
  }
  return String(value).trim();
}

let _fastDateFmtOk_=null;

function _canFormatDateFast_(){
  if(_fastDateFmtOk_===null){
    try{_fastDateFmtOk_=(String(Session.getScriptTimeZone())===String(CONFIG.TIMEZONE));}catch(e){_fastDateFmtOk_=false;}
  }
  return _fastDateFmtOk_;
}

function formatDateMinuteFast_(d){
  const p=function(n){return (n<10?'0':'')+n;};
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}

function formatDateMinute_(d){
  return _canFormatDateFast_() ? formatDateMinuteFast_(d) : Utilities.formatDate(d,CONFIG.TIMEZONE,'yyyy-MM-dd HH:mm');
}

function parseDateSafe_(rawDate) {
  if(Object.prototype.toString.call(rawDate)==='[object Date]'){
    return{obj:rawDate,str:isNaN(rawDate.getTime())?'':formatDateMinute_(rawDate)};
  }
  const str=String(rawDate||'').trim();
  if(!str) return {obj:new Date(NaN),str:''};
  const candidates=[str];
  if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(str)) candidates.push(str.replace(' ','T'));
  if(/^\d{4}-\d{2}-\d{2}$/.test(str)) candidates.push(str+'T00:00:00');
  let obj=new Date(NaN);
  for(let i=0;i<candidates.length;i++){
    const candidate=candidates[i];
    const parsed=new Date(candidate);
    if(!isNaN(parsed.getTime())){
      obj=parsed;
      break;
    }
  }
  return{obj,str:!isNaN(obj.getTime())?formatDateMinute_(obj):str};
}

function extractBookingLocationFromText_(value){
  const text=String(value||'').trim();
  if(!text) return '';
  const bracketMatch=text.match(/\[촬영장소:([^\]]+)\]/);
  if(bracketMatch&&bracketMatch[1]) return String(bracketMatch[1]).trim();
  const labelMatch=text.match(/(?:촬영장소|만나는\s*장소|장소|Location|Ort|Venue|Treffpunkt|Meeting\s*Point):\s*([^\n|]+)/i);
  if(labelMatch&&labelMatch[1]) return String(labelMatch[1]).trim();
  return '';
}

function parseBookingLocationFromRow_(row){
  const itemGroup=String(row[BOOKING_COL['촬영종류']]||'').trim();
  const storedLocation=BOOKING_COL['shooting_location']!=null ? String(row[BOOKING_COL['shooting_location']]||'').trim() : '';
  const storedLooksLikeStudioFallback=storedLocation&&_isExternalBookingItemGroup_(itemGroup)&&isStudioLocation_(storedLocation);
  if(storedLocation&&!storedLooksLikeStudioFallback) return storedLocation;
  const extraItem=String(row[BOOKING_COL['추가항목']]||'').trim();
  const memo=String(row[BOOKING_COL['요청사항']]||'').trim();
  const parsedLocation=extractBookingLocationFromText_(extraItem)||extractBookingLocationFromText_(memo);
  if(parsedLocation) return parsedLocation;
  if(_isExternalBookingItemGroup_(itemGroup)) return '';
  return STUDIO_ADDRESS;
}

function getBookingProductForRow_(row){
  const itemGroup=String(row[BOOKING_COL['촬영종류']]||'').trim();
  const productName=String(row[BOOKING_COL['상품']]||'').trim();
  if(!itemGroup||!productName) return null;
  // 상품설정 시트 밖의 코드 상품(프로모·TFP)도 찾는다 — getProductById_ 와 같은 탐색 범위.
  // 빠뜨리면 그 예약의 캘린더 소요시간이 이전 상품 길이로 남는다(리뷰 적발 2026-09-13: 여권→TFP 전환 시 75분이 아닌 여권 길이).
  return getCachedProducts_().concat(getPromoProducts_()).concat(getTfpProducts_()).find(function(p){
    return String(p.g||'').trim()===itemGroup && [p.nameKo,p.nameEn,p.nameDe,p.id].some(function(name){
      return String(name||'').trim()===productName;
    });
  })||null;
}

function getPassportComboDurationMin_(people){
  /* 여권 촬영시간(분). 4인 초과는 인당 +10분 — 사장님 확정 2026-09-15.
     이전엔 40분 고정이라 5인 이상이 온라인으로 들어오면 슬롯이 모자랐다(여권은 앞뒤 버퍼 0분).
     같은 표가 AdminV2.html passportDurationMin / booking.js passportDurationMin 에도 있다 — 같이 고칠 것. */
  const n=Math.max(1,parseInt(people,10)||1);
  const table=[0,15,20,30,40];
  return n<=4?table[n]:40+(n-4)*10;
}

function getBookingPassportComboDurationMinFromRow_(row){
  const text=[
    String(row[BOOKING_COL['추가항목']]||''),
    String(row[BOOKING_COL['요청사항']]||'')
  ].join(' | ');
  if(!/여권(?:콤보|추가촬영)/.test(text)) return 0;
  const explicit=text.match(/여권(?:콤보|추가촬영)[^|\n]*추가\s*(\d+)\s*분/);
  if(explicit&&explicit[1]) return Math.max(0,parseInt(explicit[1],10)||0);
  const people=text.match(/여권(?:콤보|추가촬영)[^|\n]*(\d+)\s*명/);
  return people&&people[1]?getPassportComboDurationMin_(people[1]):0;
}

function getBookingDurationMinFromRow_(row,fallbackMin){
  const product=getBookingProductForRow_(row);
  /* 캘린더 이벤트 길이 = **촬영시간만**(d + 여권콤보 실촬영분). prep(준비 15분)을 여기 더하면
     슬롯 계산의 타입 버퍼(B↔B 15분)와 **이중 가산**되어 30분 촬영이 45분 이벤트 + 15분 버퍼
     = 실효 60분 간격이 됐다(2026-08-16 사장님 지적). prep 은 슬롯/견적의 footprint 계산
     (booking.js·computeSlots_ 의 d+prep)에만 남긴다 — 그쪽은 새 예약이 차지할 창의 크기다. */
  if(product){
    /* 여권 상품은 **인원수**가 길이다(1인 15·2인 20·3인 30·4인 40, 5인+ 인당 +10 — getPassportComboDurationMin_, 온라인 견적과 같은 표).
       전엔 상품 기본값 d=15 만 써서, 어드민 저장·확정·일정변경·정합 점검이 캘린더를 다시 쓸 때마다 3·4인 여권 블록이 15분으로
       줄었고, 비는 15~25분을 온라인 엔진이 빈 슬롯으로 내줬다(2026-10-06 이도현 3인 16:30 ↔ JONGDEOK KIM 3인 16:45 겹침). */
    if(product.t==='passport') return Math.max(15,getPassportComboDurationMin_(row[BOOKING_COL['인원']]));
    const rowBaby=parseBookingBabyTagFromRow_(row);
    const baseMin=Math.max(Number(product.d||0),getStudioBabyShootMin_(product,rowBaby,getBookingPricedAt_(row)));   // 백일·돌 스튜디오 Basic 45분 — 견적과 같은 판정 (형제 옵션은 시간 추가 없음)
    return Math.max(15,(baseMin+getBookingPassportComboDurationMinFromRow_(row))||60);
  }
  return Math.max(15,Number(fallbackMin||0)||60);
}

function PRODUCTS_CACHE_KEY(){return'products_v7';}

function getProductsFromSheet_(){
  return ensureSheets_().productsSheet.getDataRange().getValues().slice(1).filter(r=>r[0]).map(r=>({id:r[0],g:r[1],nameKo:r[2],nameEn:r[3],nameDe:r[4],p:Math.round(r[5]||0),d:Math.round(r[6]||0),prep:Math.round(r[7]||0),t:r[8],descKo:r[9]||'',descEn:r[10]||'',descDe:r[11]||'',discountRate:Math.round(r[12]||0)}));
}

function getCachedProducts_() {
  const cache=CacheService.getScriptCache();
  try{const h=cache.get(PRODUCTS_CACHE_KEY());if(h)return JSON.parse(h);}catch(e){}
  const p=getProductsFromSheet_();
  try{cache.put(PRODUCTS_CACHE_KEY(),JSON.stringify(p),CONFIG.PRODUCTS_CACHE_TTL_SEC);}catch(e){}
  return p;
}

function getTfpProducts_(){
  return [{
    id:'tfp_portfolio',
    g:'tfp',
    t:'tfp',
    nameKo:'포트폴리오 협업 촬영',
    nameEn:'Portfolio Collaboration Session',
    nameDe:'Portfolio-Kollaboration',
    p:0,
    d:60,
    prep:15,
    descKo:'상호 무페이 협업 촬영 · 60분 · 결과물은 양측 포트폴리오에 사용합니다.',
    descEn:'Unpaid collaboration session (TFP) · 60 min · images used for both portfolios.',
    descDe:'Unbezahltes Kollaborations-Shooting (TFP) · 60 Min. · Bilder für beide Portfolios.'
  }];
}

function getPromoProducts_(){
  return [
    {
      id:'promo_schultuete_mini_2026',
      g:'promo',
      t:'promoSchultueteMini',
      nameKo:'Schultüte Mini',
      nameEn:'Schultüte Mini',
      nameDe:'Schultüte Mini',
      p:69,
      d:20,
      prep:15,
      descKo:'입학 예정 아이 1명 단독 / 20분 촬영 / 보정본 2장',
      descEn:'One school starter child / 20 min session / 2 retouched photos',
      descDe:'Ein Einschulungskind / 20 Min. Shooting / 2 bearbeitete Bilder',
      retired:true
    },
    {
      id:'promo_schultuete_classic_2026',
      g:'promo',
      t:'promoSchultueteClassic',
      nameKo:'Schultüte Classic',
      nameEn:'Schultüte Classic',
      nameDe:'Schultüte Classic',
      p:119,
      d:30,
      prep:15,
      descKo:'입학 예정 아이 1명 + 가족 짧은 컷 / 30분 촬영 / 보정본 4장',
      descEn:'One school starter child + short family portraits / 30 min session / 4 retouched photos',
      descDe:'Ein Einschulungskind + kurze Familienbilder / 30 Min. Shooting / 4 bearbeitete Bilder',
      retired:true
    },
    {
      id:'promo_schultuete_family_2026',
      g:'promo',
      t:'promoSchultueteFamily',
      nameKo:'Schultüte Family',
      nameEn:'Schultüte Family',
      nameDe:'Schultüte Family',
      p:159,
      d:40,
      prep:15,
      descKo:'가족 최대 4인 / 40분 촬영 / 보정본 5장',
      descEn:'Family up to 4 people / 40 min session / 5 retouched photos',
      descDe:'Familie bis 4 Personen / 40 Min. Shooting / 5 bearbeitete Bilder',
      retired:true
    },
    /* 연말 가족 미니세션 (2026-12-19 토 오전 1회. 사장님 2026-12-13: 크리스마스 컨셉 빼고 4인 기준 €99, 5인부터 1인 +€15, 최대 6인) ·
       15분 · 보정 3장 · 디지털만 · 현장 결제(promo 그룹은 계약금 없음). 열리는 날짜·시간은 설정 시트
       promo_start/promo_end/promo_slot_times 가 정한다(에이전트 액션 promo-set). */
    {
      id:'promo_xmas_mini_2026',
      g:'promo',
      t:'promoXmasMini',
      nameKo:'연말 가족 미니세션',
      nameEn:'Year-End Family Mini Session',
      nameDe:'Familien-Minishooting zum Jahresende',
      p:99,
      d:15,
      prep:15,
      maxPeople:6,
      descKo:'4인 기준 €99 (5인부터 1인 +€15, 최대 6인) / 15분 촬영 · 흰 배경 고정 / 보정본 3장 (디지털)',
      descEn:'€99 for up to 4 people (+€15 per extra person, max. 6) / 15 min session · white backdrop only / 3 retouched photos (digital)',
      descDe:'99 € für bis zu 4 Personen (+15 € pro weitere Person, max. 6) / 15 Min. Shooting · nur weißer Hintergrund / 3 bearbeitete Bilder (digital)'
    }
  ];
}

function getProductById_(itemId){
  const p=getCachedProducts_().concat(getPromoProducts_()).concat(getTfpProducts_()).find(x=>x.id===itemId);
  if(!p)throw new Error('유효하지 않은 상품입니다.');
  return p;
}

function roundCurrency_(value){
  return Math.round((Number(value)||0)*100)/100;
}

function formatEuroAmount_(value){
  const rounded=roundCurrency_(value);
  return Number.isInteger(rounded)?String(rounded):rounded.toFixed(2);
}

const STUDIO_BASIC_BABY_SHOOT_MIN=45;

const PRICE_2027_FROM='2027-01-01';   // 단독 줄 — 생성기(Board/Public)가 한 줄 여러 const 의 둘째 이름을 못 줍는다

function isBefore2027Price_(pricedAt){
  let d=String((parseDateSafe_(pricedAt)||{}).str||'').slice(0,10);   // Date 객체·'yyyy-MM-dd HH:mm' 모두
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) d=Utilities.formatDate(new Date(),CONFIG.TIMEZONE,'yyyy-MM-dd');   // 모르면 지금 = 예약 받는 순간
  return d<PRICE_2027_FROM;
}

function getBookingPricedAt_(row){
  if(!row) return '';
  const ts=['동의시각','accepted_at','확정일시'].map(function(h){
    return BOOKING_COL[h]!=null?(parseDateSafe_(row[BOOKING_COL[h]])||{}).obj:null;
  }).filter(function(d){return d instanceof Date&&!isNaN(d.getTime());}).map(function(d){return d.getTime();});
  if(ts.length) return new Date(Math.min.apply(null,ts));
  return String((parseDateSafe_(row[BOOKING_COL['예약일시']])||{}).str||'').slice(0,10);
}

function getStudioBabyShootMin_(item,babyType,pricedAt){
  const k=String(babyType||'').trim().toLowerCase();
  /* 2027 예약부터 백일·돌은 별도 라인(bdb/bd/bdp) — sb 45분 규칙은 2026 에 받은 예약만. pricedAt 없으면 지금. */
  return (item&&item.id==='sb'&&(k==='baekil'||k==='dol')&&isBefore2027Price_(pricedAt))?STUDIO_BASIC_BABY_SHOOT_MIN:0;
}

function parseBookingBabyTypeFromText_(text){
  const t=String(text||'');
  if(/돌촬영/.test(t)) return 'dol';
  if(/백일촬영/.test(t)) return 'baekil';
  return '';
}

function parseBookingBabyTagFromRow_(row){
  if(!row) return '';
  return parseBookingBabyTypeFromText_([
    String(row[BOOKING_COL['옵션']]||''),
    String(row[BOOKING_COL['추가항목']]||''),
    String(row[BOOKING_COL['요청사항']]||'')
  ].join(' | '));
}

function parseBookingSiblingCountFromRow_(row){
  if(!row) return 0;
  const m=(String(row[BOOKING_COL['추가항목']]||'')+' | '+String(row[BOOKING_COL['요청사항']]||'')).match(/형제추가\s*[:=]\s*(\d+)\s*명/);
  return m?parseInt(m[1],10)||0:0;
}

function normalizeReturnName_(name){
  return String(name||'').replace(/\s+/g,'').trim().toLowerCase();
}

function getCalCacheVer_(){return PropertiesService.getScriptProperties().getProperty('CAL_CACHE_VER')||'1';}

function classifyBookingType_(itemGroup){
  if(itemGroup==='pass') return 'A';
  if(itemGroup==='promo') return 'M';
  if(itemGroup==='snap'||itemGroup==='wed'||itemGroup==='biz') return 'C';
  return 'B';
}

function isStudioAutoOpenEligibleGroup_(itemGroup){
  return itemGroup==='pass'||itemGroup==='prof'||itemGroup==='stud';
}

function isStudioAutoOpenEventByFields_(title,location,isPersonal){
  if(isPersonal) return false;
  const safeTitle=String(title||'');
  if(!safeTitle) return false;
  const explicitOpen=/studio[\s_-]*(open|presence|available)|studio open|studio presence|스튜디오[\s_-]*(오픈|상주|가능)|상주/i;
  if(explicitOpen.test(safeTitle)) return true;
  if(!isStudioLocation_(location)) return false;
  return false;
}

var TRAVEL_MIN_MEMO_={};

function travelOneWayMinForLocation_(loc){
  const key=String(loc||'').trim();
  if(!key||isStudioLocation_(key)) return null;
  if(Object.prototype.hasOwnProperty.call(TRAVEL_MIN_MEMO_,key)) return TRAVEL_MIN_MEMO_[key];
  const hit=travelKmLookup_(key);
  const min=hit?Math.min(180,Math.max(20,Math.round(hit.km*0.9))):null;
  TRAVEL_MIN_MEMO_[key]=min;
  return min;
}

function travelAwareOutdoorBuffer_(loc){
  const oneWay=travelOneWayMinForLocation_(loc);
  if(oneWay==null) return CONFIG.BUFFER_OUTDOOR_MIN;
  return Math.max(CONFIG.BUFFER_OUTDOOR_MIN, oneWay+15);
}

function getRequiredBuffer_(typeNew, locNew, typeEx, locEx){
  // R (Remote consultation) → direct overlap only, no travel/setup buffer.
  if(typeNew==='R'||typeEx==='R') return 0;
  // P (Personal) → 60 min buffer (same as outdoor/snap Type C)
  if(typeNew==='P'||typeEx==='P') return CONFIG.BUFFER_OUTDOOR_MIN;
  /* M(미니세션) 끼리는 0 — 촬영 15분+준비 15분 슬롯이 이미 교체 시간을 품는다. 15분을 더 두면 예약 1건이 앞 타임까지
     닫아 6타임이 최소 2팀으로 막혔다(2026-12-13 사장님 "1개 예약 들어왔는데 슬롯이 몇 개 안 남았다"). 그 밖의 예약과는 B 와 같다. */
  if(typeNew==='M'&&typeEx==='M') return 0;
  if(typeNew==='M') typeNew='B';
  if(typeEx==='M') typeEx='B';
  // A vs A only → no buffer (passport back-to-back)
  if(typeNew==='A'&&typeEx==='A') return 0;
  /* ⚠️ C 판정을 A 일반 규칙보다 **먼저** 둔다. 원래 A||A→15 가 앞에 있어 여권↔야외가
     15분으로 뚫려 있었다(내장 assert 'A vs C → 60' 은 이미 60을 기대 — 코드만 어긋난
     잠복 버그, 2026-08-16 이동시간 버퍼 작업 중 로컬 하네스로 발견). */
  // Both C → same-location exception (같은 현장 연속 세션), 다른 장소면 두 이동 중 큰 쪽
  if(typeNew==='C'&&typeEx==='C'){
    const sameLocation=locNew&&locEx&&locNew.trim()===locEx.trim();
    if(sameLocation) return CONFIG.BUFFER_STUDIO_MIN;
    return Math.max(travelAwareOutdoorBuffer_(locNew),travelAwareOutdoorBuffer_(locEx));
  }
  // At least one C (A↔C, B↔C 포함) → 이동시간 인식 버퍼 (C 쪽의 장소 기준)
  if(typeNew==='C'||typeEx==='C') return travelAwareOutdoorBuffer_(typeNew==='C'?locNew:locEx);
  // A vs B → 15 min (여권↔스튜디오/프로필)
  if(typeNew==='A'||typeEx==='A') return CONFIG.BUFFER_STUDIO_MIN;
  // Both B → 15 min
  return CONFIG.BUFFER_STUDIO_MIN;
}

function checkConflict_(events,slotStart,slotEnd,itemGroup,newLocation){
  const newType=classifyBookingType_(itemGroup);
  const newLoc=newLocation||'';
  /* 조기 종료 창은 가능한 가장 큰 버퍼보다 넓어야 한다 — 원거리 출장 버퍼는 60분을 넘는다(하이델 105·쾰른 168분).
     60분으로 자르면 그 사이 이벤트를 버퍼 계산 전에 건너뛰어 이동시간이 안 지켜졌다(2026-12-10 검수). */
  const MAX_BUF_MS=24*60*60000;
  // events가 start asc로 정렬되어 있다고 가정 → 조기 종료 적용
  for(let i=0;i<events.length;i++){
    const ev=events[i];
    // 이벤트 시작이 slotEnd + MAX_BUF 이후면 이후 이벤트도 모두 범위 밖 → 종료
    if(ev.start>=slotEnd+MAX_BUF_MS) break;
    // 이벤트 종료가 slotStart - MAX_BUF 이전이면 이 이벤트는 무관 → 다음
    if(ev.end<=slotStart-MAX_BUF_MS) continue;
    const bufMs=getRequiredBuffer_(newType,newLoc,ev.type,ev.location)*60000;
    if((slotStart-bufMs)<ev.end&&(slotEnd+bufMs)>ev.start) return true;
  }
  return false;
}

function parseTimeBlock_(raw){
  const match=String(raw||'').trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if(!match) return null;
  const startHour=parseInt(match[1],10),startMin=parseInt(match[2],10),endHour=parseInt(match[3],10),endMin=parseInt(match[4],10);
  if([startHour,endHour].some(v=>!isFinite(v)||v<0||v>23)) return null;
  if([startMin,endMin].some(v=>![0,15,30,45].includes(v))) return null;
  if(startHour*60+startMin>=endHour*60+endMin) return null;
  return {startHour,startMin,endHour,endMin};
}

function normalizeLegacyTimeBlocksSetting_(raw){
  return String(raw||'').trim().replace(/\b11:40\b/g,'11:30');
}

function parseTimeBlocksSetting_(raw,fallback){
  const source=normalizeLegacyTimeBlocksSetting_(raw);
  const fallbackSource=normalizeLegacyTimeBlocksSetting_(fallback);
  const blocks=(source||fallbackSource).split(',').map(parseTimeBlock_).filter(Boolean);
  if(blocks.length) return blocks;
  if(source&&fallbackSource&&source!==fallbackSource) return fallbackSource.split(',').map(parseTimeBlock_).filter(Boolean);
  return [];
}

function normalizeWeekdayBookingBlocks_(blocks){
  return (blocks||[]).map(block=>{
    const startMin=block.startHour*60+block.startMin;
    const endMin=block.endHour*60+block.endMin;
    if(startMin>=12*60||endMin<=WEEKDAY_MORNING_END_MIN) return block;
    if(startMin>=WEEKDAY_MORNING_END_MIN) return null;
    return {startHour:block.startHour,startMin:block.startMin,endHour:Math.floor(WEEKDAY_MORNING_END_MIN/60),endMin:WEEKDAY_MORNING_END_MIN%60};
  }).filter(Boolean);
}

function ensureWeekdayMorningBookingBlocks_(blocks){
  const normalized=normalizeWeekdayBookingBlocks_(blocks);
  const morningBlock={startHour:9,startMin:30,endHour:Math.floor(WEEKDAY_MORNING_END_MIN/60),endMin:WEEKDAY_MORNING_END_MIN%60};
  return mergeTimeBlocks_(normalized.concat([morningBlock]));
}

function roundDownToQuarterHour_(ms){
  const step=15*60000;
  return Math.floor(ms/step)*step;
}

function minutesToTimeBlock_(startMinutes,endMinutes){
  const safeStart=Math.max(0,startMinutes);
  const safeEnd=Math.min(24*60,endMinutes);
  if(safeEnd<=safeStart) return null;
  return {
    startHour:Math.floor(safeStart/60),
    startMin:safeStart%60,
    endHour:Math.floor(safeEnd/60),
    endMin:safeEnd%60
  };
}

function mergeTimeBlocks_(blocks){
  const ranges=(blocks||[]).map(block=>{
    if(!block) return null;
    const start=block.startHour*60+block.startMin;
    const end=block.endHour*60+block.endMin;
    if(end<=start) return null;
    return {start,end};
  }).filter(Boolean).sort((a,b)=>a.start-b.start);
  if(!ranges.length) return [];
  const merged=[ranges[0]];
  for(let i=1;i<ranges.length;i+=1){
    const current=ranges[i];
    const prev=merged[merged.length-1];
    if(current.start<=prev.end){
      prev.end=Math.max(prev.end,current.end);
      continue;
    }
    merged.push({start:current.start,end:current.end});
  }
  return merged.map(range=>minutesToTimeBlock_(range.start,range.end)).filter(Boolean);
}

function getStudioAutoOpenWindows_(events){
  const candidates=(events||[])
    .filter(ev=>isStudioAutoOpenEventByFields_(ev&&ev.title,ev&&ev.location,!!(ev&&ev.isPersonal)))
    .map(ev=>({start:ev.start,end:ev.end}))
    .sort((a,b)=>a.start-b.start);
  if(!candidates.length) return [];
  const merged=[candidates[0]];
  for(let i=1;i<candidates.length;i+=1){
    const current=candidates[i];
    const prev=merged[merged.length-1];
    if(current.start<=prev.end){
      prev.end=Math.max(prev.end,current.end);
      continue;
    }
    merged.push({start:current.start,end:current.end});
  }
  return merged;
}

function getLastStudioBookingEndMsForDate_(events){
  return (events||[])
    .filter(function(ev){
      if(!ev) return false;
      if(isStudioAutoOpenEventByFields_(ev.title,ev.location,!!ev.isPersonal)) return false;
      return isStudioPresenceEvent_(ev);
    })
    .reduce(function(maxEnd,ev){
      const endMs=Number(ev.end)||0;
      return endMs>maxEnd?endMs:maxEnd;
    },0);
}

function getStudioAutoOpenBlocksForDate_(dateStr,events){
  const windows=getStudioAutoOpenWindows_(events);
  if(!windows.length) return [];
  const dayStart=new Date(`${dateStr}T00:00:00`).getTime();
  const dayEnd=new Date(`${dateStr}T23:59:59`).getTime()+1000;
  const lastStudioBookingEndMs=getLastStudioBookingEndMsForDate_(events);
  const extendedEndMs=lastStudioBookingEndMs>0
    ? Math.min(dayEnd,lastStudioBookingEndMs+(30*60000))
    : 0;
  return windows.map(window=>{
    const start=roundUpToQuarterHour_(Math.max(window.start,dayStart));
    const effectiveWindowEnd=extendedEndMs>0?Math.max(window.end,extendedEndMs):window.end;
    const end=roundDownToQuarterHour_(Math.min(effectiveWindowEnd,dayEnd));
    if(end<=start) return null;
    return minutesToTimeBlock_(
      Math.floor((start-dayStart)/60000),
      Math.floor((end-dayStart)/60000)
    );
  }).filter(Boolean);
}

function getBookingTimeBlocksForDate_(dateStr,itemGroup,studioPresenceEvents){
  return applyMorningBlock_(dateStr,getBookingTimeBlocksForDateRaw_(dateStr,itemGroup,studioPresenceEvents));
}

function getBookingTimeBlocksForDateRaw_(dateStr,itemGroup,studioPresenceEvents){
  const baseBlocks=getTimeBlocksForDate_(dateStr,itemGroup);
  if(!isStudioAutoOpenEligibleGroup_(itemGroup)) return baseBlocks;
  const extraBlocks=getStudioAutoOpenBlocksForDate_(dateStr,studioPresenceEvents||[]);
  if(!extraBlocks.length) return baseBlocks;
  const todayStr=Utilities.formatDate(new Date(),CONFIG.TIMEZONE,'yyyy-MM-dd');
  if(dateStr===todayStr){
    return extraBlocks;
  }
  return mergeTimeBlocks_(baseBlocks.concat(extraBlocks));
}

function parseDateRangeListSetting_(raw){
  return String(raw||'').split(',').map(part=>part.trim()).filter(Boolean).map(function(part){
    let days=null;
    const dayMatch=part.match(/[\s(]+([일월화수목금토]{1,7})\)?$/);
    if(dayMatch){
      const parsed=dayMatch[1].split('').map(ch=>DAY_CHARS_.indexOf(ch));
      days=parsed.filter((d,i)=>parsed.indexOf(d)===i).sort((a,b)=>a-b);
      part=part.slice(0,dayMatch.index).trim();
    }
    const range=part.match(/^(\d{4}-\d{2}-\d{2})\s*[~–—]\s*(\d{4}-\d{2}-\d{2})$/);
    if(range){
      const from=range[1]<=range[2]?range[1]:range[2],to=range[1]<=range[2]?range[2]:range[1];
      return{from,to,days};
    }
    if(/^\d{4}-\d{2}-\d{2}$/.test(part)) return{from:part,to:part,days};
    return null;
  }).filter(Boolean);
}

function isMorningBlockedDate_(dateStr){
  const day=new Date(`${dateStr}T00:00:00`).getDay();
  return parseDateRangeListSetting_(getSettingsMap_().morning_block_ranges||'')
    .some(r=>dateStr>=r.from&&dateStr<=r.to&&(!r.days||!r.days.length||r.days.indexOf(day)>-1));
}

function applyMorningBlock_(dateStr,blocks){
  if(!blocks.length||!isMorningBlockedDate_(dateStr)) return blocks;
  const cut=MORNING_BLOCK_CUTOFF_MIN;
  return blocks.map(function(b){
    const start=b.startHour*60+b.startMin,end=b.endHour*60+b.endMin;
    if(end<=cut) return null;      // 통째로 오전 → 삭제
    if(start>=cut) return b;       // 통째로 오후 → 유지
    return {startHour:Math.floor(cut/60),startMin:cut%60,endHour:b.endHour,endMin:b.endMin};  // 걸침 → 13:00부터
  }).filter(Boolean);
}

function getLeadTimeCutoffMs_(dateStr,itemGroup,studioPresenceEvents){
  const now=Date.now();
  if(isStudioAutoOpenEligibleGroup_(itemGroup)){
    const autoOpenBlocks=getStudioAutoOpenBlocksForDate_(dateStr,studioPresenceEvents||[]);
    const todayStr=Utilities.formatDate(new Date(),CONFIG.TIMEZONE,'yyyy-MM-dd');
    if(autoOpenBlocks.length&&dateStr===todayStr){
      return roundUpToQuarterHour_(now);
    }
  }
  return now+(CONFIG.MIN_BOOKING_NOTICE_MIN*60000);
}

function getWeekdayBookingBlocks_(){
  const settings=getSettingsMap_();
  return ensureWeekdayMorningBookingBlocks_(parseTimeBlocksSetting_(settings.weekday_hours,DEFAULT_BOOKING_HOURS.weekday));
}

function getSaturdayBookingBlocks_(){
  const settings=getSettingsMap_();
  return parseTimeBlocksSetting_(settings.saturday_hours,DEFAULT_BOOKING_HOURS.saturday);
}

function getTimeBlocksForDate_(dateStr,itemGroup){
  const day=new Date(`${dateStr}T00:00:00`).getDay();
  if(itemGroup==='wed'||itemGroup==='biz') return[{startHour:8,startMin:0,endHour:22,endMin:0}];
  if(day>=2&&day<=5) return getWeekdayBookingBlocks_();
  if(day===6) return getSaturdayBookingBlocks_();
  return[];
}

function computeSlots_(dateStr,events,totalDur,itemGroup,newLocation,studioPresenceEvents){
  const slotSet={},loc=newLocation||'';
  const leadTimeCutoff=getLeadTimeCutoffMs_(dateStr,itemGroup,studioPresenceEvents);
  getBookingTimeBlocksForDate_(dateStr,itemGroup,studioPresenceEvents).forEach(b=>{
    const bs=new Date(`${dateStr}T${('0'+b.startHour).slice(-2)}:${('0'+b.startMin).slice(-2)}:00`).getTime();
    const be=new Date(`${dateStr}T${('0'+b.endHour).slice(-2)}:${('0'+b.endMin).slice(-2)}:00`).getTime();
    for(let t=bs;t<be;t+=15*60000){
      if(t<leadTimeCutoff||t+totalDur*60000>be) continue;
      if(!checkConflict_(events,t,t+totalDur*60000,itemGroup,loc)){
        const dt=new Date(t);
        const key=`${('0'+dt.getHours()).slice(-2)}:${('0'+dt.getMinutes()).slice(-2)}`;
        slotSet[key]=true;
      }
    }
  });
  return Object.keys(slotSet).sort();
}

function isSelectPickupEventTitle_(title){
  return String(title||'').indexOf(SELECT_PICKUP_EVENT_PREFIX)===0;
}

function isStudioLocation_(location){
  const safe=String(location||'').toLowerCase().replace(/[\s,.-]/g,'');
  if(!safe) return false;
  return safe.indexOf('holzwegpassage3')>=0
    || safe.indexOf('61440oberursel')>=0
    || safe.indexOf('holzwegpassgae3')>=0;
}

function isStudioPresenceEvent_(ev){
  const isPersonal=!!(ev&&ev.isPersonal);
  if(isPersonal) return false;
  const safeTitle=String(ev&&ev.title||'');
  if(!safeTitle||isSelectPickupEventTitle_(safeTitle)) return false;
  /* ⚠️ 부재(야외) 판정을 **위치보다 먼저** 본다. 수기/MRT 예약 이벤트에는 스튜디오 주소가
     location 으로 박히는 경우가 있어, 위치를 먼저 믿으면 야외 촬영이 "재실"로 둔갑한다 —
     2026-08-30(일) MRT 야외촬영 시간에 픽업 슬롯이 열려 실제 예약이 들어온 사고(차수진 16:00).
     픽업 가능 시간 = 사장님이 스튜디오에 머무는 시간(사장님 규칙 2026-08-16). */
  if(CONFIG.OUTDOOR_TITLE_KEYWORDS.some(kw=>safeTitle.indexOf(kw)>=0)) return false;
  if(/기업|행사|영상|Corporate|Event|Video|Firmen|Individualangebot/i.test(safeTitle)) return false;
  if(/마이리얼트립|리얼트립|MRT|출장/i.test(safeTitle)) return false;
  if(isStudioLocation_(ev&&ev.location)) return true;
  if(/여권|비자|Passfoto|Passport|passport/i.test(safeTitle)) return true;
  return /프로필|profile|Profil|스튜디오|studio|가족|family|커플|couple|백일|돌|baby/i.test(safeTitle);
}

function roundUpToQuarterHour_(ms){
  const step=15*60000;
  return Math.ceil(ms/step)*step;
}

function _isExternalBookingItemGroup_(itemGroup){
  const group=String(itemGroup||'').trim();
  return group==='snap'||group==='wed'||group==='biz'||group==='마이리얼트립';
}

const PASS_COUNTRY_LABELS_={KR:'한국',DE:'독일',JP:'일본',CN:'중국',US:'미국',OTHER:'기타'};

function _parsePassCountryMemo_(memo){
  const m=String(memo||'').match(/\[국가별 신청\][^\n]*/);
  if(!m) return {found:false,groups:[],raw:''};
  const body=m[0].replace(/^\[국가별 신청\]\s*/,'');
  const groups=body.split(',').map(function(seg){
    const g=String(seg||'').trim().match(/^(\d+)\s*명\s*:\s*(.+)$/);
    if(!g) return null;
    return {people:Math.max(1,parseInt(g[1],10)||1),
            countries:g[2].split('+').map(function(x){return x.trim();}).filter(Boolean)};
  }).filter(Boolean);
  return {found:true,groups:groups,raw:m[0]};
}

function _expandPassPersonCountries_(memo,people,inherit){
  const groups=_parsePassCountryMemo_(memo).groups||[];
  const out=[];
  groups.forEach(function(g){
    const codes=(g.countries||[]).map(_passCountryCode_).filter(Boolean);
    for(let i=0;i<g.people&&out.length<people;i++) out.push(codes.slice());
  });
  const last=out.length?out[out.length-1]:[];
  while(out.length<people) out.push(inherit===false?[]:last.slice());
  return out.slice(0,people);
}

function resolvePassPersonCountriesForRow_(row,people,inherit){
  const expanded=_expandPassPersonCountries_(String(row[BOOKING_COL['요청사항']]||''),people,inherit);
  const hasReal=expanded.some(function(cs){
    return (cs||[]).some(function(c){return c&&c!=='OTHER';});});
  const optionCount=parseInt((String(row[BOOKING_COL['옵션']]||'')
    .match(/국가\s*(\d+)\s*개\s*\/\s*인/)||[])[1],10)||0;
  if(!hasReal&&optionCount>1){
    return {countries:buildInvoicePassPersonCountries_(people,optionCount),fromOption:true,optionCount:optionCount};
  }
  return {countries:expanded,fromOption:false,optionCount:optionCount};
}

function _passCountryCode_(v){
  const s=String(v||'').trim();
  if(!s) return '';
  if(/^[A-Za-z]{2,6}$/.test(s)&&PASS_COUNTRY_LABELS_[s.toUpperCase()]) return s.toUpperCase();
  const hit=Object.keys(PASS_COUNTRY_LABELS_).filter(function(k){return PASS_COUNTRY_LABELS_[k]===s;})[0];
  return hit||'OTHER';
}

function parseBookingColorProfileAddonFromText_(text){
  const m=String(text||'').match(/\[컬러프로필추가:\s*(\d+)\s*명\]/);
  return m?parseInt(m[1],10)||0:0;
}

function parseBookingColorProfileAddonFromRow_(row){ return parseBookingColorProfileAddonFromText_(row[BOOKING_COL['요청사항']]); }

function parseBookingPassComboPeopleFromRow_(row){
  const m=String(row[BOOKING_COL['요청사항']]||'').match(/\[여권콤보:\s*(\d+)\s*명\]/)
    ||String(row[BOOKING_COL['추가항목']]||'').match(/여권\s?콤보\s*[:=]\s*(\d+)\s*명/);
  return m?parseInt(m[1],10)||0:0;
}

function onsiteExtrasStateForRow_(row){
  return {opt:parseBookingOptionKeysFromRow_(row),   // 급행 포함(옵션 열에서만)
    passAddon:parseBookingPassComboPeopleFromRow_(row),sibling:parseBookingSiblingCountFromRow_(row),
    cp:parseBookingColorProfileAddonFromRow_(row),baby:parseBookingBabyTagFromRow_(row)};
}

function parseBookingOptionKeysFromText_(text){
  const raw=String(text||'');
  const found=[];
  const add=function(key){ if(found.indexOf(key)===-1) found.push(key); };
  raw.split(/[|,\n]/).map(function(part){return String(part||'').trim();}).forEach(function(part){
    if(part==='dog'||/반려동물|\bpets?\b|haustier/i.test(part)) add('dog');   // \b — 고객 요청사항의 'Peter'·'competent' 가 반려동물 +15€ 로 읽혔다(2026-10-08 검토)
    if(part==='bg'||/추가\s*배경|extra\s*background|zus[aä]tzlicher?\s*hintergrund/i.test(part)) add('bg');
    if(part==='outfit'||/추가\s*의상|extra\s*outfit/i.test(part)) add('outfit');
    // 급행 — 키 그대로이거나 급행 라벨(발행 동기화가 옵션 열에 라벨을 되쓴다). 셀렉 요약('급행(셀렉)')·사업자 'Express-Lieferung' 은 매칭 안 됨
    if(part==='express'||/급행\s*작업|express\s*delivery|express-bearbeitung/i.test(part)) add('express');
    if(part==='video') add('video');   // 프리웨딩 3분 영상 — 키 그대로만(메모 낱말 오인 방지, 2026-12-10 검수)
  });
  return found;
}

function parseBookingOptionKeysFromRow_(row){
  const opt=String(row[BOOKING_COL['옵션']]||'');
  /* 급행은 옵션 열에서만 — 추가항목엔 고객이 쓴 요청사항이 섞여 있어 "express delivery 가능한가요?" 같은 질문이
     '급행 구매' 로 읽혔다(어드민 수정 창이 체크된 채 열려 저장 한 번에 무료 급행이 됨, 2026-09-29 검토). */
  /* [예약 세부내역] 블록엔 고객 요청사항이 그대로 복사돼 있다 — "추가 배경도 가능할까요?" 가 산 옵션으로 읽혀 재견적·인보이스에
     안 산 줄이 찍혔다(2026-10-08 검토). 어드민 예약 수정과 같은 식으로 잘라낸다(보드 생성기가 주석 속 함수명도 따라가므로 이름을 적지 않는다). */
  const extra=String(row[BOOKING_COL['추가항목']]||'').replace(/\n?\[예약 세부내역\][\s\S]*$/,'');
  const keys=parseBookingOptionKeysFromText_([opt,extra].join(' | '))
    .filter(function(k){return k!=='express';});
  if(parseBookingOptionKeysFromText_(opt).indexOf('express')>-1) keys.push('express');
  return keys;
}

function parseMoneyValue_(value){
  if(value===null || value===undefined || value==='') return 0;
  if(typeof value==='number') return isFinite(value) ? value : 0;
  let raw=String(value).trim();
  if(!raw) return 0;
  if(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(raw)) return 0;
  const negative=/^\s*-/.test(raw) || /^\s*\(.*\)\s*$/.test(raw);
  let s=raw.replace(/[^0-9,.-]/g,'').replace(/-/g,'');
  if(!s) return 0;
  const lastComma=s.lastIndexOf(',');
  const lastDot=s.lastIndexOf('.');
  if(lastComma>-1 && lastDot>-1){
    s=lastComma>lastDot
      ? s.replace(/\./g,'').replace(',', '.')
      : s.replace(/,/g,'');
  }else if(lastComma>-1){
    const decimals=s.length-lastComma-1;
    s=(decimals>0 && decimals<=2)
      ? s.replace(/\./g,'').replace(',', '.')
      : s.replace(/,/g,'');
  }else if(lastDot>-1){
    const decimals=s.length-lastDot-1;
    const dotCount=(s.match(/\./g)||[]).length;
    if(dotCount>1 || decimals===3) s=s.replace(/\./g,'');
  }
  const parsed=Number(s);
  if(!isFinite(parsed)) return 0;
  return negative ? -parsed : parsed;
}

const PREP_SHEET_NAME='촬영준비설문';

const PREP_HEADERS=['예약장부행','제출일시','수정일시','언어','촬영종류','상품','고객명','촬영일시','답변JSON','요약','참고링크'];

const PREP_COL=PREP_HEADERS.reduce(function(m,h,i){m[h]=i;return m;},{});

const SELECT_SHEET_NAME='사진셀렉';

const SELECT_HEADERS=['세션ID','생성일시','고객명','이메일','연락처','촬영일','촬영종류','상품','기본보정수','리터칭단가','언어','드라이브링크','예약장부행','제출일시','선택사진','추가보정수','추가보정금액','추가인화','추가인화금액','마케팅동의','총추가금액','상태','재발송횟수','재발송일시','어드민알림','보정본발송일시','셀렉마감일','1차알림일','2차알림일','3차알림일','최종알림단계','재수정요청횟수','추가금인보이스번호','보정후안내메일발송일시','수령방식','픽업일시','우편주소','픽업캘린더ID','페이지버전','재수정요청메모','재수정요청이력JSON','포토카드선택','마케팅보너스수','서비스컷수','고객출력주문JSON','고객출력주문일시','고객출력주문상태','출력완료일시','출력완료매수','픽업안내메일발송일시','수령완료일시','수령방법','수령메모','픽업리마인드발송일시','픽업리마인드횟수','수령직전상태','별점JSON','압축본링크','추가보정조기이행요청','픽업전날알림','급행','보정설문JSON'];

const SELECT_COL=SELECT_HEADERS.reduce((acc,h,i)=>{acc[h]=i;return acc;},{});

function isSelectFinalLockedStatus_(status){
  const s=String(status||'').trim();
  return ['최종작업완료','작업완료'].indexOf(s)>-1;
}

function selectPrintMemoTag_(memo){
  const m=String(memo||'').match(/^\s*셀렉\s*:\s*([A-Za-z0-9_-]+)/);
  return m?m[1]:'';
}

function isSelectHandoverOpen_(row){
  if(SELECT_COL['수령완료일시']==null) return true;
  const handoverAt=parseDateSafe_(row[SELECT_COL['수령완료일시']]).str.slice(0,16);
  if(!handoverAt) return true;
  const printAt=SELECT_COL['출력완료일시']!=null?parseDateSafe_(row[SELECT_COL['출력완료일시']]).str.slice(0,16):'';
  return !!(printAt&&printAt>handoverAt);
}

function buildInvoicePassPersonCountries_(people,countryCount){
  const count=Math.max(1,parseInt(countryCount,10)||1);
  const baseCodes=['KR','DE','US','JP','CN','FR','IT','ES','NL','CH'];
  const countries=baseCodes.slice(0,count);
  while(countries.length<count) countries.push('C'+(countries.length+1));
  const out=[];
  for(let i=0;i<Math.max(1,parseInt(people,10)||1);i++) out.push(countries.slice());
  return out;
}

const TRAVEL_KM_TABLE_=[
  {re:/bad\s*homburg|kur-?\s*und\s*kongress|바트\s*홈부르크/i, city:'바트홈부르크', km:8},
  {re:/steinbach|슈타인바흐/i,                  city:'슈타인바흐',   km:6},
  {re:/kronberg|k[öo]nigstein|oberursel|크론베르크|쾨니히슈타인|오버우어젤/i, city:'크론베르크·쾨니히슈타인', km:7},
  {re:/flughafen|fraport|airport|공항/i,        city:'프랑크푸르트 공항', km:25},
  {re:/messe|메세/i,                            city:'프랑크푸르트 메세',  km:20},
  {re:/frankfurt|프랑크푸르트/i,                city:'프랑크푸르트',      km:17},
  {re:/hanau|하나우/i,       city:'하나우',        km:40},
  {re:/wiesbaden|비스바덴/i, city:'비스바덴',      km:46},
  {re:/darmstadt|다름슈타트/i, city:'다름슈타트',  km:45},
  {re:/gie[sß]en|기센/i,     city:'기센',          km:45},
  {re:/mainz|마인츠/i,       city:'마인츠',        km:50},
  {re:/aschaffenburg|아샤펜부르크/i, city:'아샤펜부르크', km:75},
  {re:/marburg|마르부르크/i, city:'마르부르크',    km:80},
  {re:/heidelberg|하이델베르크/i, city:'하이델베르크', km:100},
  {re:/fulda|풀다/i,         city:'풀다',          km:105},
  {re:/koblenz|코블렌츠/i,   city:'코블렌츠',      km:125},
  {re:/k[öo]ln|cologne|쾰른/i, city:'쾰른',        km:170},
];

function travelKmLookup_(text){
  const t=String(text||'');
  for(let i=0;i<TRAVEL_KM_TABLE_.length;i++){
    if(TRAVEL_KM_TABLE_[i].re.test(t)) return TRAVEL_KM_TABLE_[i];
  }
  return null;
}
