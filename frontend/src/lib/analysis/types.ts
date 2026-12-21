import type { MonthlyElectricityCosts } from "./electricity-savings";
import type { PvgisResults } from "./pvgis";

export type GeoTiffAnalysis = {
  success: boolean;
  filename: string;
  saved_filename: string;
  file_size_mb: number;
  metadata: {
    driver: string;
    width: number;
    height: number;
    bands: number;
    dtype: string;
    crs: string | null;
    crs_epsg: number | null;
    crs_is_projected: boolean;
    crs_unit: string | null;
    gsd_x: number;
    gsd_y: number;
    pixel_area_m2: number | null;
    image_area_m2?: number;
    tile_size?: number;
    bounds: { left: number; bottom: number; right: number; top: number };
  };
  validation: { is_valid: boolean; errors: string[]; warnings: string[] };
};

export type DetectedLocation = {
  region_id: number;
  confidence: number;
  mask_pixel_area: number;
  area_m2: number;
  center_pixel: { x: number; y: number };
  map_coordinate: { x: number; y: number; crs: string | null };
  latitude: number | null;
  longitude: number | null;
  bbox_pixel?: [number, number, number, number];
  label_bbox_pixel?: [number, number, number, number];
  /** Result of the OpenStreetMap building filter. Only accepted regions count towards totals. */
  osm_status: OsmStatus;
  /** Share of the mask that lies on an OSM building, or null when OSM could not decide. */
  building_overlap_ratio: number | null;
};

export type OsmStatus = "accepted" | "rejected" | "needs_review";

export type OsmFilter = {
  source: string;
  attribution: string;
  overlap_threshold: number;
  building_count: number | null;
  state: "applied" | "unavailable" | "no_buildings" | "disabled" | "not_needed";
  message: string | null;
};

export type DetectionResult = {
  success: boolean;
  filename: string;
  analyzed_at?: string;
  image_width?: number;
  image_height?: number;
  tile_size?: number;
  tiles_processed?: number;
  panel_count: number;
  region_count?: number;
  region_counts?: { before_filter: number; accepted: number; rejected: number; needs_review: number };
  osm_filter?: OsmFilter;
  analysis_id?: string | null;
  history_saved?: boolean;
  history_error?: string;
  confidence: number;
  mask_pixel_area: number;
  pixel_area_m2: number;
  detected_area_m2: number;
  capacity_kwp: number;
  area_method?: "equal_area";
  detected_locations?: DetectedLocation[];
  input_preview: string;
  result_image: string;
  region_geometry?: string;
};

export type AnalysisRecord = {
  id: string;
  analyzed_at: string | null;
  metadata: GeoTiffAnalysis;
  detection: DetectionResult;
  computed: AnalysisComputed;
};

/** Values the web app calculates after detection, stored with the analysis in PostgreSQL. */
export type AnalysisComputed = {
  pvgis?: PvgisResults;
  excluded_region_ids?: number[];
  electricity_costs?: MonthlyElectricityCosts;
};

export type UploadRequirements = {
  min_size: number;
  max_size: number;
  min_bands: number;
  sample_available?: boolean;
  recommended_min_gsd: number;
  max_gsd: number;
};
