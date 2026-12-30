// Supabase createClient<Database>에 전달하는 타입 구조
// Row: DB에서 읽을 때, Insert: 삽입할 때 (nullable/default 컬럼은 optional), Update: 수정할 때 (전부 optional)

export type 역할타입 = 'admin' | 'user'

import type { EquipmentFunctions, EquipmentTables, Json } from '@/lib/equipment/types'

// 매입 계산서 금액이 가는 곳. DB의 check 제약과 같은 목록이다.
export type 매입분류 = '공사' | '수량배분' | '공용배분' | '공통비' | '투입실적포함'
export type 매입배분항목 = '3W6W' | '덤프' | '접속' | '크레인'

export type Database = {
  public: {
    Tables: EquipmentTables & {
      사용자: {
        Row: {
          id: string
          이름: string
          이메일: string
          역할: 역할타입
          생성일: string
        }
        Insert: {
          id: string
          이름?: string
          이메일: string
          역할?: 역할타입
          생성일?: string
        }
        Update: {
          id?: string
          이름?: string
          이메일?: string
          역할?: 역할타입
          생성일?: string
        }
        Relationships: []
      }
      거래처: {
        Row: {
          id: number
          거래처코드: string
          거래처명: string
          보험료제외율: number | null
          하도전용율: number | null
          법인: string | null
          비고: string | null
          생성일: string
        }
        Insert: {
          id?: number
          거래처코드: string
          거래처명: string
          보험료제외율?: number | null
          하도전용율?: number | null
          법인?: string | null
          비고?: string | null
          생성일?: string
        }
        Update: {
          id?: number
          거래처코드?: string
          거래처명?: string
          보험료제외율?: number | null
          하도전용율?: number | null
          법인?: string | null
          비고?: string | null
          생성일?: string
        }
        Relationships: []
      }
      공사단가: {
        Row: {
          id: number
          적용시작일: string
          투입구분: string
          주간단가: number
          야간단가: number | null
          생성자: string | null
          생성일: string
        }
        Insert: {
          id?: number
          적용시작일: string
          투입구분: string
          주간단가: number
          야간단가?: number | null
          생성자?: string | null
          생성일?: string
        }
        Update: {
          id?: number
          적용시작일?: string
          투입구분?: string
          주간단가?: number
          야간단가?: number | null
          생성자?: string | null
          생성일?: string
        }
        Relationships: []
      }
      수주: {
        Row: {
          id: number
          지중no: string
          공사번호: string | null
          공사명: string
          법인: string | null
          공사구분: string | null
          공사종류: string | null
          공사현장: string | null
          작업구분: string | null
          시공상태: string | null
          준공여부: boolean
          정산상태: string | null
          포장여부: boolean
          자재청구여부: boolean
          발주자_id: number | null
          원청사_id: number | null
          공사담당: string | null
          감독자: string | null
          관리자: string | null
          관리자_연락처: string | null
          수용가: string | null
          수용가_연락처: string | null
          수주금액_공급가: number | null
          착공일: string | null
          준공일: string | null
          준공액_공급가: number | null
          달성율: number | null
          보험료율: number | null
          하도전용율: number | null
          참고사항: string | null
          생성자: string | null
          생성일: string
          수정자: string | null
          수정일: string | null
          공무담당자_id: number | null
          정산담당자_id: number | null
        }
        Insert: {
          id?: number
          지중no: string
          공사번호?: string | null
          공사명: string
          법인?: string | null
          공사구분?: string | null
          공사종류?: string | null
          공사현장?: string | null
          작업구분?: string | null
          시공상태?: string | null
          준공여부?: boolean
          정산상태?: string | null
          포장여부?: boolean
          자재청구여부?: boolean
          발주자_id?: number | null
          원청사_id?: number | null
          공사담당?: string | null
          감독자?: string | null
          관리자?: string | null
          관리자_연락처?: string | null
          수용가?: string | null
          수용가_연락처?: string | null
          수주금액_공급가?: number | null
          착공일?: string | null
          준공일?: string | null
          준공액_공급가?: number | null
          달성율?: number | null
          보험료율?: number | null
          하도전용율?: number | null
          참고사항?: string | null
          생성자?: string | null
          생성일?: string
          수정자?: string | null
          수정일?: string | null
          공무담당자_id?: number | null
          정산담당자_id?: number | null
        }
        Update: {
          id?: number
          지중no?: string
          공사번호?: string | null
          공사명?: string
          법인?: string | null
          공사구분?: string | null
          공사종류?: string | null
          공사현장?: string | null
          작업구분?: string | null
          시공상태?: string | null
          준공여부?: boolean
          정산상태?: string | null
          포장여부?: boolean
          자재청구여부?: boolean
          발주자_id?: number | null
          원청사_id?: number | null
          공사담당?: string | null
          감독자?: string | null
          관리자?: string | null
          관리자_연락처?: string | null
          수용가?: string | null
          수용가_연락처?: string | null
          수주금액_공급가?: number | null
          착공일?: string | null
          준공일?: string | null
          준공액_공급가?: number | null
          달성율?: number | null
          보험료율?: number | null
          하도전용율?: number | null
          참고사항?: string | null
          생성자?: string | null
          생성일?: string
          수정자?: string | null
          수정일?: string | null
          공무담당자_id?: number | null
          정산담당자_id?: number | null
        }
        Relationships: []
      }
      기성: {
        Row: {
          id: number
          수주_id: number
          차수: number
          기성일: string | null
          기성액_공급가: number | null
          생성자: string | null
          생성일: string
          작업내용: string | null
          담당공무_id: number | null
        }
        Insert: {
          id?: number
          수주_id: number
          차수: number
          기성일?: string | null
          기성액_공급가?: number | null
          생성자?: string | null
          생성일?: string
          작업내용?: string | null
          담당공무_id?: number | null
        }
        Update: {
          id?: number
          수주_id?: number
          차수?: number
          기성일?: string | null
          기성액_공급가?: number | null
          생성자?: string | null
          생성일?: string
          작업내용?: string | null
          담당공무_id?: number | null
        }
        Relationships: []
      }
      공사이력: {
        Row: {
          id: number
          수주_id: number
          작업일자: string
          성과금액: number | null
          작업내용: string | null
          담당공무_id: number | null
          준공정산: boolean
        }
        Insert: {
          id?: number
          수주_id: number
          작업일자: string
          성과금액?: number | null
          작업내용?: string | null
          담당공무_id?: number | null
          준공정산?: boolean
        }
        Update: {
          id?: number
          수주_id?: number
          작업일자?: string
          성과금액?: number | null
          작업내용?: string | null
          담당공무_id?: number | null
          준공정산?: boolean
        }
        Relationships: []
      }
      투입실적: {
        Row: {
          id: number
          수주_id: number
          투입일: string
          상용직_주: number
          상용직_야: number
          일용직_주: number
          일용직_야: number
          모범신호수_주: number
          모범신호수_야: number
          w6_주: number
          w6_야: number
          w3_주: number
          w3_야: number
          덤프15t_주: number
          덤프15t_야: number
          크레인_주: number
          크레인_야: number
          물청소차_주: number
          물청소차_야: number
          mcm_주: number
          mcm_야: number
          재료비인_주: number
          재료비인_야: number
          접속_주: number
          접속_야: number
          외주1: number
          외주2: number
          기타재료비: number
          생성자: string | null
          생성일: string
          수정자: string | null
          수정일: string | null
        }
        Insert: {
          id?: number
          수주_id: number
          투입일: string
          상용직_주?: number
          상용직_야?: number
          일용직_주?: number
          일용직_야?: number
          모범신호수_주?: number
          모범신호수_야?: number
          w6_주?: number
          w6_야?: number
          w3_주?: number
          w3_야?: number
          덤프15t_주?: number
          덤프15t_야?: number
          크레인_주?: number
          크레인_야?: number
          물청소차_주?: number
          물청소차_야?: number
          mcm_주?: number
          mcm_야?: number
          재료비인_주?: number
          재료비인_야?: number
          접속_주?: number
          접속_야?: number
          외주1?: number
          외주2?: number
          기타재료비?: number
          생성자?: string | null
          생성일?: string
          수정자?: string | null
          수정일?: string | null
        }
        Update: {
          id?: number
          수주_id?: number
          투입일?: string
          상용직_주?: number
          상용직_야?: number
          일용직_주?: number
          일용직_야?: number
          모범신호수_주?: number
          모범신호수_야?: number
          w6_주?: number
          w6_야?: number
          w3_주?: number
          w3_야?: number
          덤프15t_주?: number
          덤프15t_야?: number
          크레인_주?: number
          크레인_야?: number
          물청소차_주?: number
          물청소차_야?: number
          mcm_주?: number
          mcm_야?: number
          재료비인_주?: number
          재료비인_야?: number
          접속_주?: number
          접속_야?: number
          외주1?: number
          외주2?: number
          기타재료비?: number
          생성자?: string | null
          생성일?: string
          수정자?: string | null
          수정일?: string | null
        }
        Relationships: []
      }
      투입실적상세: {
        Row: {
          id: number
          투입실적_id: number
          투입구분: string
          주간수량: number
          야간수량: number
          생성일: string
        }
        Insert: {
          id?: number
          투입실적_id: number
          투입구분: string
          주간수량?: number
          야간수량?: number
          생성일?: string
        }
        Update: {
          id?: number
          투입실적_id?: number
          투입구분?: string
          주간수량?: number
          야간수량?: number
          생성일?: string
        }
        Relationships: []
      }
      공사현장: {
        Row: { id: number; 현장명: string; 생성일: string }
        Insert: { id?: number; 현장명: string; 생성일?: string }
        Update: { id?: number; 현장명?: string; 생성일?: string }
        Relationships: []
      }
      시스템설정: {
        Row: {
          키: string
          값: string
          설명: string | null
        }
        Insert: {
          키: string
          값: string
          설명?: string | null
        }
        Update: {
          키?: string
          값?: string
          설명?: string | null
        }
        Relationships: []
      }
      계획금액: {
        Row: {
          년월: string       // 'YYYY-MM' 형식, PK
          금액: number
          입력자: string | null
          생성일: string
        }
        Insert: {
          년월: string
          금액: number
          입력자?: string | null
          생성일?: string
        }
        Update: {
          년월?: string
          금액?: number
          입력자?: string | null
          생성일?: string
        }
        Relationships: []
      }
      dashboard_공사: {
        Row: {
          id: number
          지중no: string
          공사명: string
          진행날짜: string
          등록일: string
          삭제됨: boolean
        }
        Insert: {
          id?: number
          지중no: string
          공사명: string
          진행날짜: string
          등록일?: string
          삭제됨?: boolean
        }
        Update: {
          id?: number
          지중no?: string
          공사명?: string
          진행날짜?: string
          등록일?: string
          삭제됨?: boolean
        }
        Relationships: []
      }
      공무담당자: {
        Row: { id: number; 이름: string; 생성일: string; 퇴사일: string | null }
        Insert: { id?: number; 이름: string; 생성일?: string; 퇴사일?: string | null }
        Update: { id?: number; 이름?: string; 생성일?: string; 퇴사일?: string | null }
        Relationships: []
      }
      audit_log: {
        Row: {
          id: number
          table_name: string
          operation: 'INSERT' | 'UPDATE' | 'DELETE'
          row_id: number | null
          old_data: Record<string, unknown> | null
          new_data: Record<string, unknown> | null
          changed_at: string
        }
        Insert: {
          id?: number
          table_name: string
          operation: 'INSERT' | 'UPDATE' | 'DELETE'
          row_id?: number | null
          old_data?: Record<string, unknown> | null
          new_data?: Record<string, unknown> | null
          changed_at?: string
        }
        Update: {
          id?: number
          table_name?: string
          operation?: 'INSERT' | 'UPDATE' | 'DELETE'
          row_id?: number | null
          old_data?: Record<string, unknown> | null
          new_data?: Record<string, unknown> | null
          changed_at?: string
        }
        Relationships: []
      }
      공무_월간계획: {
        Row: { id: number; 공무_id: number; year: number; month: number; 구분: '공사' | '공무'; 월간계획금액: number }
        Insert: { id?: number; 공무_id: number; year: number; month: number; 구분: '공사' | '공무'; 월간계획금액?: number }
        Update: { id?: number; 공무_id?: number; year?: number; month?: number; 구분?: '공사' | '공무'; 월간계획금액?: number }
        Relationships: []
      }
      공무_주간보고: {
        Row: {
          id: number; 공무_id: number; year: number; week_no: number; 항목순서: number
          수주_id: number | null; 지중no: string | null; 공사명: string
          금주작업: string | null; 차주작업: string | null
          금주계획: number; 금주실적: number; 차주계획: number
          구분: '공사' | '공무'; 비고: string | null
          erp_공사이력_id: number | null; erp_기성_id: number | null
        }
        Insert: {
          id?: number; 공무_id: number; year: number; week_no: number; 항목순서?: number
          수주_id?: number | null; 지중no?: string | null; 공사명?: string
          금주작업?: string | null; 차주작업?: string | null
          금주계획?: number; 금주실적?: number; 차주계획?: number
          구분: '공사' | '공무'; 비고?: string | null
          erp_공사이력_id?: number | null; erp_기성_id?: number | null
        }
        Update: {
          id?: number; 공무_id?: number; year?: number; week_no?: number; 항목순서?: number
          수주_id?: number | null; 지중no?: string | null; 공사명?: string
          금주작업?: string | null; 차주작업?: string | null
          금주계획?: number; 금주실적?: number; 차주계획?: number
          구분?: '공사' | '공무'; 비고?: string | null
          erp_공사이력_id?: number | null; erp_기성_id?: number | null
        }
        Relationships: []
      }
      whitelist: {
        Row: {
          kakao_id: string
          user_name: string
          role: string
          updated_at: string
        }
        Insert: {
          kakao_id: string
          user_name: string
          role?: string
          updated_at?: string
        }
        Update: {
          kakao_id?: string
          user_name?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      자재_선종: {
        Row: { id: number; 코드: string; 전압: string; 정렬: number }
        Insert: { id?: number; 코드: string; 전압: string; 정렬?: number }
        Update: { id?: number; 코드?: string; 전압?: string; 정렬?: number }
        Relationships: []
      }
      자재_드럼: {
        Row: { id: number; 선종_id: number; 초기길이: number; 제조표기: string | null; 입고일: string; 사용처공사: string | null; 입고묶음: string; 생성일: string; 작성자: string | null }
        Insert: { id?: number; 선종_id: number; 초기길이: number; 제조표기?: string | null; 입고일: string; 사용처공사?: string | null; 입고묶음: string; 생성일?: string; 작성자?: string | null }
        Update: { id?: number; 선종_id?: number; 초기길이?: number; 제조표기?: string | null; 입고일?: string; 사용처공사?: string | null; 입고묶음?: string; 생성일?: string; 작성자?: string | null }
        Relationships: []
      }
      자재_드럼기록: {
        Row: { id: number; 드럼_id: number; 출고일: string; 공사명: string; 사용량: number | null; 복귀일: string | null; 출고묶음: string; 생성일: string; 작성자: string | null }
        Insert: { id?: number; 드럼_id: number; 출고일: string; 공사명: string; 사용량?: number | null; 복귀일?: string | null; 출고묶음: string; 생성일?: string; 작성자?: string | null }
        Update: { id?: number; 드럼_id?: number; 출고일?: string; 공사명?: string; 사용량?: number | null; 복귀일?: string | null; 출고묶음?: string; 생성일?: string; 작성자?: string | null }
        Relationships: []
      }
      자재_품목: {
        // 3단 계층(대분류 > 중분류 > 소분류). 없는 단계는 null이 아니라 '' — unique 제약이
        // null끼리를 서로 다른 값으로 봐서 중복이 조용히 통과하는 걸 막는다.
        Row: { id: number; 대분류: string; 중분류: string; 소분류: string; 단위: string; 정렬: number }
        Insert: { id?: number; 대분류: string; 중분류?: string; 소분류?: string; 단위?: string; 정렬?: number }
        Update: { id?: number; 대분류?: string; 중분류?: string; 소분류?: string; 단위?: string; 정렬?: number }
        Relationships: []
      }
      자재_품목기록: {
        // 비고 = 건별 자유 메모(입고처·공사명·지역 등). 수기 대장이 그 칸을 그렇게 쓰고 있어서
        // '공사명'이라는 이름을 버렸다 — 담기는 값에 대한 거짓말이 된다.
        Row: { id: number; 품목_id: number; 변화량: number; 일자: string; 비고: string | null; 생성일: string; 작성자: string | null }
        Insert: { id?: number; 품목_id: number; 변화량: number; 일자: string; 비고?: string | null; 생성일?: string; 작성자?: string | null }
        Update: { id?: number; 품목_id?: number; 변화량?: number; 일자?: string; 비고?: string | null; 생성일?: string; 작성자?: string | null }
        Relationships: []
      }
      공사이력카드: {
        // 수주 1건당 1장. 금액·공사시행·감독자/관리자는 수주·공사이력에서 읽는다(여기 중복 저장 금지).
        // 수정자·수정일은 DB 트리거가 찍는다 — 앱에서 보내지 않는다.
        Row: {
          id: number; 수주_id: number; 시공통보_접수일: string | null; 공사개요: string | null
          추가연락처: string | null; 진행사항: string | null; 향후계획: string | null
          생성일: string; 수정일: string; 수정자: string | null
        }
        Insert: {
          id?: number; 수주_id: number; 시공통보_접수일?: string | null; 공사개요?: string | null
          추가연락처?: string | null; 진행사항?: string | null; 향후계획?: string | null
        }
        Update: {
          시공통보_접수일?: string | null; 공사개요?: string | null
          추가연락처?: string | null; 진행사항?: string | null; 향후계획?: string | null
        }
        Relationships: []
      }
      공사이력카드_설정: {
        // 한 행(id=1)만 존재. 행은 마이그레이션이 만들고 앱은 update만 한다(insert·delete 정책 없음).
        // gem_링크는 DB check로 https:// 만 허용. 수정일은 트리거가 찍는다.
        Row: { id: number; gem_링크: string | null; 수정일: string }
        Insert: { id?: number; gem_링크?: string | null }
        Update: { gem_링크?: string | null }
        Relationships: []
      }
      매입계산서: {
        // 홈택스 원본은 수정·삭제 정책이 없다. 쓰기는 매입계산서_올리기 함수로만 한다.
        Row: {
          id: number; 출처: '홈택스' | '수기'; 승인번호: string | null; 작성일자: string; 발급일자: string | null
          공급자번호: string | null; 상호: string; 공급가액: number; 세액: number; 합계금액: number
          종류: string; 품목: Json; 비고: string; 생성일: string
        }
        Insert: {
          출처: '홈택스' | '수기'; 승인번호?: string | null; 작성일자: string; 발급일자?: string | null
          공급자번호?: string | null; 상호: string; 공급가액: number; 세액?: number; 합계금액: number
          종류: string; 품목?: Json; 비고?: string
        }
        Update: Record<string, never>
        Relationships: []
      }
      매입계산서_배정: {
        // 쓰기는 매입계산서_배정저장 함수로만 한다(합계 검사가 거기에 있다).
        Row: { id: number; 계산서_id: number; 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: number; 메모: string; 생성일: string }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      매입거래처_규칙: {
        Row: { id: number; 공급자번호: string; 상호: string; 분류: Exclude<매입분류, '공사'>; 배분항목: 매입배분항목 | null; 생성일: string }
        Insert: { 공급자번호: string; 상호: string; 분류: Exclude<매입분류, '공사'>; 배분항목: 매입배분항목 | null }
        Update: { 분류?: Exclude<매입분류, '공사'>; 배분항목?: 매입배분항목 | null }
        Relationships: []
      }
      매입계산서_업로드: {
        Row: { id: number; 기간시작: string; 기간끝: string; 전체건수: number; 신규건수: number; 생성일: string }
        Insert: { 기간시작: string; 기간끝: string; 전체건수: number; 신규건수: number }
        Update: Record<string, never>
        Relationships: []
      }
      월급여: {
        // 관리자만 읽는다. 근무월은 늘 1일('YYYY-MM-01')이다.
        Row: { id: number; 근무월: string; 급여총액: number; 급여인원: number; 메모: string; 생성일: string; 수정일: string }
        Insert: { 근무월: string; 급여총액: number; 급여인원: number; 메모?: string }
        Update: { 근무월?: string; 급여총액?: number; 급여인원?: number; 메모?: string }
        Relationships: []
      }
      손익비교_자료: {
        // 관리자만 읽는다. 달은 늘 1일('YYYY-MM-01'), 금액은 모두 원. null은 '아직 모름'이고 0원과 다르다. 계산서_* 두 칸은 더 쓰지 않는다(부가세_자료로 대체).
        Row: { id: number; 달: string; 집계표_매출: number | null; 집계표_비용: number | null; 계산서_매출: number | null; 계산서_기준일: string | null; 생성일: string; 수정일: string }
        Insert: { 달: string; 집계표_매출?: number | null; 집계표_비용?: number | null; 계산서_매출?: number | null; 계산서_기준일?: string | null }
        Update: { 달?: string; 집계표_매출?: number | null; 집계표_비용?: number | null; 계산서_매출?: number | null; 계산서_기준일?: string | null }
        Relationships: []
      }
      부가세_자료: {
        // 관리자만 읽는다. 홈택스 부가세 신고자료의 기별 합계. 금액은 모두 원, 부가세 뺀 공급가액.
        Row: { id: number; 연도: number; 기: number; 매출: number; 매입_세금계산서: number; 매입_계산서: number; 매입_카드: number; 매입_현금영수증: number; 조회일: string; 생성일: string; 수정일: string }
        Insert: { 연도: number; 기: number; 매출: number; 매입_세금계산서: number; 매입_계산서: number; 매입_카드: number; 매입_현금영수증: number; 조회일: string }
        Update: { 연도?: number; 기?: number; 매출?: number; 매입_세금계산서?: number; 매입_계산서?: number; 매입_카드?: number; 매입_현금영수증?: number; 조회일?: string }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: EquipmentFunctions & {
      매입계산서_올리기: { Args: { p_계산서들: Json; p_기간시작: string; p_기간끝: string }; Returns: Json }
      자재외주_집계: { Args: { p_기준일: string }; Returns: Json }
      매입계산서_배정저장: { Args: { p_계산서_id: number; p_배정들: Json }; Returns: number }
    }
    Enums: Record<string, never>
  }
}

// 각 테이블의 Row 타입 — 컴포넌트에서 편하게 import해서 쓸 수 있도록 re-export
export type 사용자Row      = Database['public']['Tables']['사용자']['Row']
export type 거래처Row      = Database['public']['Tables']['거래처']['Row']
export type 공사단가Row    = Database['public']['Tables']['공사단가']['Row']
export type 수주Row        = Database['public']['Tables']['수주']['Row']
export type 기성Row        = Database['public']['Tables']['기성']['Row']
export type 공사이력Row    = Database['public']['Tables']['공사이력']['Row']
export type 투입실적Row    = Database['public']['Tables']['투입실적']['Row']
export type 투입실적상세Row = Database['public']['Tables']['투입실적상세']['Row']
export type 시스템설정Row  = Database['public']['Tables']['시스템설정']['Row']
export type 계획금액Row    = Database['public']['Tables']['계획금액']['Row']
export type 공사현장Row    = Database['public']['Tables']['공사현장']['Row']
export type dashboard_공사Row = Database['public']['Tables']['dashboard_공사']['Row']
export type whitelistRow = Database['public']['Tables']['whitelist']['Row']

// Insert 타입 re-export
export type 사용자Insert   = Database['public']['Tables']['사용자']['Insert']
export type 거래처Insert   = Database['public']['Tables']['거래처']['Insert']
export type 공사단가Insert = Database['public']['Tables']['공사단가']['Insert']
export type 수주Insert     = Database['public']['Tables']['수주']['Insert']
export type 기성Insert     = Database['public']['Tables']['기성']['Insert']
export type 공사이력Insert = Database['public']['Tables']['공사이력']['Insert']
export type 투입실적Insert = Database['public']['Tables']['투입실적']['Insert']
export type 투입실적상세Insert = Database['public']['Tables']['투입실적상세']['Insert']
export type dashboard_공사Insert = Database['public']['Tables']['dashboard_공사']['Insert']

// Update 타입 re-export
export type 수주Update     = Database['public']['Tables']['수주']['Update']
export type 기성Update     = Database['public']['Tables']['기성']['Update']
export type 공사이력Update = Database['public']['Tables']['공사이력']['Update']
export type 투입실적Update = Database['public']['Tables']['투입실적']['Update']
export type 투입실적상세Update = Database['public']['Tables']['투입실적상세']['Update']
export type dashboard_공사Update = Database['public']['Tables']['dashboard_공사']['Update']

// 공무 관련 타입 re-export
export type 공무담당자Row    = Database['public']['Tables']['공무담당자']['Row']
export type 공무_월간계획Row = Database['public']['Tables']['공무_월간계획']['Row']
export type 공무_주간보고Row = Database['public']['Tables']['공무_주간보고']['Row']
export type 공무_주간보고Insert = Database['public']['Tables']['공무_주간보고']['Insert']

// 투입구분 enum — 공사단가.투입구분, 투입실적 컬럼 매핑에 사용
export const 투입구분목록 = [
  '상용직', '일용직', '모범신호수',
  '6W', '3W', '덤프15T', '크레인', '물청소차', 'MCM',
  '재료비/인', '접속', '기타',
] as const
export type 투입구분타입 = (typeof 투입구분목록)[number]

// 자재관리 타입 re-export
export type 자재_선종Row     = Database['public']['Tables']['자재_선종']['Row']
export type 자재_드럼Row     = Database['public']['Tables']['자재_드럼']['Row']
export type 자재_드럼기록Row = Database['public']['Tables']['자재_드럼기록']['Row']
export type 자재_품목Row     = Database['public']['Tables']['자재_품목']['Row']
export type 자재_품목기록Row = Database['public']['Tables']['자재_품목기록']['Row']
export type 공사이력카드Row = Database['public']['Tables']['공사이력카드']['Row']
export type 공사이력카드_설정Row = Database['public']['Tables']['공사이력카드_설정']['Row']
export type 매입계산서Row = Database['public']['Tables']['매입계산서']['Row']
export type 매입계산서_업로드Row = Database['public']['Tables']['매입계산서_업로드']['Row']
export type 매입계산서_배정Row = Database['public']['Tables']['매입계산서_배정']['Row']
export type 매입거래처_규칙Row = Database['public']['Tables']['매입거래처_규칙']['Row']
export type 월급여Row = Database['public']['Tables']['월급여']['Row']
export type 손익비교_자료Row = Database['public']['Tables']['손익비교_자료']['Row']
export type 부가세_자료Row = Database['public']['Tables']['부가세_자료']['Row']
export type 자재_드럼Insert     = Database['public']['Tables']['자재_드럼']['Insert']
export type 자재_드럼기록Insert = Database['public']['Tables']['자재_드럼기록']['Insert']
export type 자재_품목기록Insert = Database['public']['Tables']['자재_품목기록']['Insert']
