export interface InventoryItem {
  id: string;
  name: string;
  count: number;
  category: string;
  timestamp: number;
  imageBase64: string;
  notes?: string;
  confidence?: string;
  // We keep 'locations' for backward compatibility but moving towards 'detections'
  locations?: Array<{x: number, y: number}>; 
  detections?: Array<DetectedObject>;
}

export interface DetectedObject {
  id?: string;
  box_2d?: [number, number, number, number]; // ymin, xmin, ymax, xmax
  point?: {x: number, y: number}; // Fallback center point
}

export interface AnalysisResult {
  count: number;
  item_name: string;
  description: string;
  confidence_level: 'Alto' | 'Médio' | 'Baixo';
  category_suggestion: string;
  detected_items: Array<{
    box_2d: [number, number, number, number]; // ymin, xmin, ymax, xmax
    label?: string;
  }>;
}

export enum AppView {
  DASHBOARD = 'DASHBOARD',
  CAMERA = 'CAMERA',
  POINT_SELECTION = 'POINT_SELECTION',
  ANALYSIS = 'ANALYSIS',
  RESULT = 'RESULT',
  DETAILS = 'DETAILS'
}