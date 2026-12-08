export interface Column {
  name: string;
  data_type: string;
  nullable: boolean;
  is_primary_key: boolean;
  is_auto_increment: boolean;
  max_length: number | null;
  default_value: string | null;
}

export interface Table {
  schema: string | null;
  name: string;
  columns: Column[];
}
