export interface HealthReport {
  id: string;
  bmi: number;
  bmiCategory: string;
  healthScore: number;
  deficiencies: { 
    name: string; 
    confidence: number; 
    explanation: string;
    reasons: string[];
  }[];
  dietPlan: {
    morning: string[];
    lunch: string[];
    evening: string[];
    dinner: string[];
    avoid: string[];
  };
  goal: 'loss' | 'gain' | 'maintain';
  timestamp: any;
}

export interface UserProfile {
  userId: string;
  name: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  height: number;
  weight: number;
  goal: 'loss' | 'gain' | 'maintain';
  symptoms: string[];
  scans: {
    face?: string;
    nail?: string;
    tongue?: string;
  };
  manualInputs: {
    paleNails?: boolean;
    paleTongue?: boolean;
    crackedTongue?: boolean;
    paleSkin?: boolean;
  };
  currentReport?: HealthReport;
  history?: HealthReport[];
}

export const SYMPTOMS = [
  { id: 'fatigue', label: 'Fatigue', weight: 10 },
  { id: 'hair_loss', label: 'Hair Loss', weight: 15 },
  { id: 'pale_skin', label: 'Pale Skin', weight: 15 },
  { id: 'bone_pain', label: 'Bone Pain', weight: 20 },
  { id: 'dizziness', label: 'Dizziness', weight: 10 }
];

export const DEFICIENCY_DATA = {
  'Iron Deficiency': {
    explanation: 'Low iron levels can lead to anemia, affecting oxygen transport in your blood.',
    baseFoods: ['Spinach', 'Beetroot', 'Dates', 'Red Meat', 'Lentils'],
    avoid: ['Excessive Tea/Coffee with meals', 'Calcium supplements at same time']
  },
  'Vitamin D Deficiency': {
    explanation: 'Essential for bone health and immune function. Often caused by lack of sunlight.',
    baseFoods: ['Milk', 'Egg Yolk', 'Fatty Fish', 'Mushrooms'],
    avoid: ['Highly processed snacks', 'Excessive soda']
  },
  'Vitamin B12 Deficiency': {
    explanation: 'Crucial for nerve tissue health, brain function, and red blood cells.',
    baseFoods: ['Eggs', 'Dairy Products', 'Chicken', 'Fish', 'Fortified Cereals'],
    avoid: ['Excessive Alcohol', 'Strict vegan diet without supplements']
  }
};
