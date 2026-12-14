import type { Grant } from "./access";

export interface Campus {
  id: number;
  name: string;
  city: string | null;
  timezone: string;
  active: boolean;
}

export interface Me {
  id: number;
  name: string;
  email: string;
  isSuperadmin: boolean;
  mustChangePassword: boolean;
  grants: Grant[];
  campuses: Campus[];
}

export interface ServiceType {
  id: number;
  campus_id: number;
  name: string;
  description: string | null;
  color: string;
  sort_order: number;
  active: boolean;
}

export interface Schedule {
  id: number;
  campus_id: number;
  service_type_id: number;
  weekday: number;
  start_time: string;
  active: boolean;
}

export interface Metric {
  id: number;
  key: string;
  label: string;
  description: string | null;
  category: "pessoas" | "veiculos" | "outros";
  include_in_total: boolean;
  required: boolean;
  sort_order: number;
  active: boolean;
}

export interface AttendanceRecord {
  id: number;
  campus_id: number;
  service_type_id: number;
  service_type_name: string;
  service_type_color: string;
  service_date: string;
  start_time: string;
  weekday: number;
  event_name: string | null;
  responsible_name: string | null;
  notes: string | null;
  values: Record<string, number>; // metric key -> valor (ausente = não contado)
  total: number;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SummaryKpi {
  key: string;
  label: string;
  category: "pessoas" | "veiculos" | "outros" | "total";
  /** Em quantos cultos a métrica foi contada no período. */
  counted: number;
  total: number;
  average: number;
  previousAverage: number | null;
}

export interface AttendanceSummary {
  period: { from: string; to: string };
  recordCount: number;
  kpis: SummaryKpi[];
  totalKpi: SummaryKpi;
  series: { bucket: string; total: number; services: number; average: number }[];
  byServiceType: { id: number; name: string; color: string; services: number; average: number; total: number }[];
  bySlot: { weekday: number; start_time: string; services: number; average: number; max: number }[];
  topServices: { id: number; service_date: string; start_time: string; name: string; total: number }[];
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: string[];
  user_count: number;
}

export interface UserRow {
  id: number;
  name: string;
  email: string;
  active: boolean;
  is_superadmin: boolean;
  last_login_at: string | null;
  roles: { role_id: number; role_name: string; campus_id: number | null; campus_name: string | null }[];
}
