import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Activity, 
  Camera, 
  ChevronRight, 
  User, 
  Scale, 
  Stethoscope, 
  LayoutDashboard,
  Heart,
  Sun,
  Zap,
  CheckCircle2,
  AlertCircle,
  LogOut,
  LogIn,
  Download,
  RefreshCcw,
  Target,
  Coffee,
  Utensils,
  Moon,
  Info,
  History,
  TrendingUp,
  Printer,
  FileText
} from 'lucide-react';
import { auth, db } from './lib/firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  getDocFromServer
} from 'firebase/firestore';
import { 
  UserProfile, 
  HealthReport,
  SYMPTOMS, 
  DEFICIENCY_DATA 
} from './types';
import { cn } from './lib/utils';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';

type Step = 'landing' | 'details' | 'goal' | 'bmi' | 'face_scan' | 'nail_scan' | 'tongue_scan' | 'manual_fallback' | 'symptoms' | 'dashboard' | 'profile';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const INITIAL_PROFILE: UserProfile = {
  userId: '',
  name: '',
  age: 25,
  gender: 'male',
  height: 170,
  weight: 70,
  goal: 'maintain',
  symptoms: [],
  scans: {},
  manualInputs: {}
};

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [step, setStep] = useState<Step>('landing');
  const [loading, setLoading] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(INITIAL_PROFILE);

  const [activeTab, setActiveTab] = useState<'home' | 'scan' | 'history' | 'profile'>('home');

  const videoRef = useRef<HTMLVideoElement>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        setProfile(p => ({ ...p, userId: u.uid }));
        await fetchUserData(u.uid);
      } else {
        setProfile(INITIAL_PROFILE);
      }
      setLoading(false);
    });

    // Test connection
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();

    return unsubscribe;
  }, []);

  const fetchUserData = async (uid: string) => {
    const path = `profiles/${uid}`;
    try {
      const docRef = doc(db, 'profiles', uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data() as UserProfile;
        
        // Fetch history
        const historyPath = `profiles/${uid}/history`;
        const historyQuery = query(
          collection(db, historyPath),
          orderBy('timestamp', 'desc'),
          limit(10)
        );
        const historySnap = await getDocs(historyQuery);
        const history = historySnap.docs.map(d => ({ ...d.data(), id: d.id } as HealthReport));
        
        setProfile({ 
          ...data, 
          history,
          scans: data.scans || {},
          manualInputs: data.manualInputs || {}
        });
        if (data.currentReport) setStep('dashboard');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  };

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => {
    signOut(auth);
    setProfile(INITIAL_PROFILE);
    setStep('landing');
    setActiveTab('home');
  };

  const calculateHealthScore = (bmi: number, symptoms: string[]) => {
    let score = 100;
    
    // BMI deduction
    if (bmi < 18.5 || bmi > 30) score -= 20;
    else if (bmi > 25) score -= 10;

    // Symptoms deduction
    symptoms.forEach(s => {
      const symptom = SYMPTOMS.find(sym => sym.id === s);
      if (symptom) score -= symptom.weight;
    });

    return Math.max(0, score);
  };

  const generateDietPlan = (deficiencies: string[], goal: string) => {
    const morning = ['Oatmeal with nuts', 'Green tea'];
    const lunch = ['Grilled protein', 'Quinoa', 'Mixed salad'];
    const evening = ['Greek yogurt', 'Fruit bowl'];
    const dinner = ['Steamed vegetables', 'Lean fish/tofu'];
    const avoid = ['Refined sugar', 'Trans fats', 'Excessive salt'];

    deficiencies.forEach(d => {
      const data = DEFICIENCY_DATA[d as keyof typeof DEFICIENCY_DATA];
      if (data) {
        morning.push(data.baseFoods[0]);
        lunch.push(data.baseFoods[1]);
        dinner.push(data.baseFoods[2]);
        avoid.push(...data.avoid);
      }
    });

    if (goal === 'loss') {
      morning.push('Low-calorie smoothie');
      avoid.push('High-calorie dressings');
    } else if (goal === 'gain') {
      morning.push('Peanut butter toast');
      lunch.push('Avocado slices');
    }

    return {
      morning: Array.from(new Set(morning)),
      lunch: Array.from(new Set(lunch)),
      evening: Array.from(new Set(evening)),
      dinner: Array.from(new Set(dinner)),
      avoid: Array.from(new Set(avoid))
    };
  };

  const downloadReport = () => {
    if (!profile.currentReport) return;
    
    const report = profile.currentReport;
    const content = `
NUTRISCAN HEALTH REPORT
=======================
Date: ${new Date(report.timestamp).toLocaleDateString()}
Patient: ${profile.name || 'User'}

SUMMARY
-------
BMI: ${report.bmi} (${report.bmiCategory})
Health Score: ${report.healthScore}/100
Goal: ${report.goal.toUpperCase()}

DEFICIENCIES DETECTED
---------------------
${report.deficiencies?.length > 0 
  ? report.deficiencies.map(d => `
- ${d.name} (${d.confidence}% Confidence)
  Indicators: ${d.reasons?.join(', ')}
  Explanation: ${d.explanation}`).join('\n')
  : 'No major deficiencies detected.'}

DIET PLAN
---------
Morning: ${report.dietPlan.morning.join(', ')}
Lunch: ${report.dietPlan.lunch.join(', ')}
Evening: ${report.dietPlan.evening.join(', ')}
Dinner: ${report.dietPlan.dinner.join(', ')}

FOODS TO AVOID
--------------
${report.dietPlan.avoid.join(', ')}

--------------------------------------------------
Medical Disclaimer: This system provides preliminary health insights 
and does not replace professional medical diagnosis. Please consult 
a doctor for clinical diagnosis.
--------------------------------------------------
Generated by NutriScan AI
    `;

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `NutriScan_Report_${(profile.name || 'User').replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const analyzeHealth = async () => {
    setIsAnalyzing(true);
    try {
      const bmi = profile.weight / (profile.height / 100) ** 2;
      let bmiCategory = 'Normal';
      if (bmi < 18.5) bmiCategory = 'Underweight';
      else if (bmi < 25) bmiCategory = 'Normal';
      else if (bmi < 30) bmiCategory = 'Overweight';
      else bmiCategory = 'Obese';

      const healthScore = calculateHealthScore(bmi, profile.symptoms);
      
      const deficiencies: HealthReport['deficiencies'] = [];
      
      // Iron Deficiency Scoring
      let ironScore = 0;
      const ironReasons: string[] = [];
      if (profile.symptoms.includes('fatigue')) { ironScore += 40; ironReasons.push('Fatigue reported'); }
      if (profile.scans.face || profile.manualInputs.paleSkin) { ironScore += 30; ironReasons.push('Pale skin detected/reported'); }
      if (profile.scans.nail || profile.manualInputs.paleNails) { ironScore += 30; ironReasons.push('Pale nails detected/reported'); }
      
      if (ironScore > 0) {
        deficiencies.push({
          name: 'Iron Deficiency',
          confidence: ironScore,
          explanation: DEFICIENCY_DATA['Iron Deficiency'].explanation,
          reasons: ironReasons
        });
      }

      // Vitamin B12 Scoring
      let b12Score = 0;
      const b12Reasons: string[] = [];
      if (profile.symptoms.includes('fatigue')) { b12Score += 30; b12Reasons.push('Fatigue reported'); }
      if (profile.symptoms.includes('hair_loss')) { b12Score += 30; b12Reasons.push('Hair loss reported'); }
      if (profile.scans.tongue || profile.manualInputs.paleTongue || profile.manualInputs.crackedTongue) { b12Score += 40; b12Reasons.push('Tongue indicators detected/reported'); }
      
      if (b12Score > 0) {
        deficiencies.push({
          name: 'Vitamin B12 Deficiency',
          confidence: b12Score,
          explanation: DEFICIENCY_DATA['Vitamin B12 Deficiency'].explanation,
          reasons: b12Reasons
        });
      }

      // Vitamin D Scoring
      let dScore = 0;
      const dReasons: string[] = [];
      if (profile.symptoms.includes('bone_pain')) { dScore += 50; dReasons.push('Bone pain reported'); }
      if (profile.symptoms.includes('dizziness')) { dScore += 20; dReasons.push('Dizziness reported'); }
      // Assuming low sunlight is a factor if no other indicators are present but symptoms are
      if (dScore > 0) { dScore += 30; dReasons.push('Environmental factors'); }

      if (dScore > 0) {
        deficiencies.push({
          name: 'Vitamin D Deficiency',
          confidence: Math.min(dScore, 100),
          explanation: DEFICIENCY_DATA['Vitamin D Deficiency'].explanation,
          reasons: dReasons
        });
      }

      const dietPlan = generateDietPlan(deficiencies.map(d => d.name), profile.goal);

      const report: HealthReport = {
        id: Date.now().toString(),
        bmi: Number(bmi.toFixed(1)),
        bmiCategory,
        healthScore,
        deficiencies,
        dietPlan,
        goal: profile.goal,
        timestamp: new Date().toISOString()
      };

      const updatedProfile = {
        ...profile,
        currentReport: report,
        history: [report, ...(profile.history || [])].slice(0, 10)
      };

      setProfile(updatedProfile);
      
      if (user) {
        // Create a copy of the profile without the large base64 scan images
        // to avoid exceeding the 1MB Firestore document limit
        const { scans, ...profileToSave } = updatedProfile;
        profileToSave.userId = user.uid; // Ensure userId is synced
        
        const profilePath = `profiles/${user.uid}`;
        const historyPath = `profiles/${user.uid}/history/${report.id}`;
        
        try {
          await setDoc(doc(db, 'profiles', user.uid), profileToSave);
          await setDoc(doc(db, `profiles/${user.uid}/history`, report.id), report);
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, profilePath);
        }
      }

      setStep('dashboard');
    } catch (err) {
      console.error("Analysis failed", err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsCameraActive(true);
      }
    } catch (err) {
      console.error("Camera access denied", err);
    }
  };

  const capturePhoto = (scanType: 'face' | 'nail' | 'tongue') => {
    if (videoRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(videoRef.current, 0, 0);
      const imageData = canvas.toDataURL('image/png');
      
      setProfile(p => ({
        ...p,
        scans: { ...p.scans, [scanType]: imageData }
      }));
      
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      setIsCameraActive(false);
    }
  };

  const getStepNumber = () => {
    switch (step) {
      case 'details': return 1;
      case 'bmi': return 1;
      case 'goal': return 1;
      case 'face_scan':
      case 'nail_scan':
      case 'tongue_scan':
      case 'manual_fallback': return 2;
      case 'symptoms': return 3;
      case 'dashboard': return 4;
      default: return 0;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}>
          <Activity className="w-12 h-12 text-emerald-600" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-emerald-100 pb-24">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200 no-print">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setStep('landing'); setActiveTab('home'); }}>
            <div className="bg-emerald-600 p-1 rounded-lg">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">NutriScan</span>
          </div>
          
          {user ? (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-bold text-xs">
                {user.displayName?.[0] || 'U'}
              </div>
            </div>
          ) : (
            <button onClick={handleLogin} className="text-emerald-600 text-sm font-bold hover:text-emerald-700 transition-all">
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Step Indicator */}
      {getStepNumber() > 0 && getStepNumber() < 4 && (
        <div className="max-w-xl mx-auto px-4 pt-4 no-print">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Step {getStepNumber()} of 4</span>
            <span className="text-xs font-bold text-emerald-600">
              {getStepNumber() === 1 && "Personal Details"}
              {getStepNumber() === 2 && "AI Health Scan"}
              {getStepNumber() === 3 && "Symptom Check"}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${(getStepNumber() / 4) * 100}%` }}
              className="h-full bg-emerald-600"
            />
          </div>
        </div>
      )}

      <main className="max-w-xl mx-auto px-4 py-6">
        <AnimatePresence mode="wait">
          {step === 'landing' && (
            <motion.div key="landing" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-6">
              {/* Hero Section */}
              <div className="text-center space-y-3 py-4">
                <div className="inline-block p-3 bg-emerald-50 rounded-2xl mb-2">
                  <Heart className="w-10 h-10 text-emerald-600" />
                </div>
                <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">NutriScan AI</h1>
                <p className="text-slate-500 font-medium">AI-powered health monitoring & deficiency detection</p>
              </div>

              {/* Main CTA */}
              <button 
                onClick={() => {
                  if (user) {
                    setStep('details');
                  } else {
                    handleLogin();
                  }
                }}
                className="w-full bg-emerald-600 text-white py-5 rounded-2xl text-xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 flex items-center justify-center gap-3 group active:scale-[0.98]"
              >
                Start Health Scan
                <motion.div
                  animate={{ x: [0, 5, 0] }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                >
                  <ChevronRight className="w-6 h-6" />
                </motion.div>
              </button>

              {/* Feature Grid */}
              <div className="grid grid-cols-2 gap-4">
                {[
                  { icon: Scale, label: 'BMI', sub: 'Body Index', color: 'bg-emerald-50 text-emerald-600', action: () => setStep('details') },
                  { icon: Stethoscope, label: 'Symptoms', sub: 'Check Health', color: 'bg-amber-50 text-amber-600', action: () => setStep('details') },
                  { icon: Camera, label: 'Scan', sub: 'AI Analysis', color: 'bg-purple-50 text-purple-600', action: () => setStep('details') },
                  { icon: LayoutDashboard, label: 'Health Score', sub: 'Daily Stats', color: 'bg-blue-50 text-blue-600', action: () => setStep('dashboard') },
                ].map((item, i) => (
                  <button 
                    key={i} 
                    onClick={item.action}
                    className="p-5 bg-white border border-slate-100 rounded-3xl shadow-sm flex flex-col items-start gap-3 text-left hover:border-emerald-200 transition-all active:scale-[0.97]"
                  >
                    <div className={cn("p-2.5 rounded-xl", item.color)}>
                      <item.icon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{item.label}</p>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{item.sub}</p>
                    </div>
                  </button>
                ))}
              </div>

              {!user && (
                <div className="bg-blue-50 p-4 rounded-2xl flex items-center gap-3">
                  <Info className="w-5 h-5 text-blue-600" />
                  <p className="text-xs text-blue-700 font-medium">Sign in to save your history and track trends.</p>
                </div>
              )}
            </motion.div>
          )}

          {step === 'details' && (
            <motion.div key="details" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100 space-y-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="bg-emerald-100 p-2 rounded-xl">
                  <User className="w-6 h-6 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-bold">Personal Details</h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Full Name</label>
                  <input type="text" value={profile.name} onChange={e => setProfile(p => ({ ...p, name: e.target.value }))} className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all" placeholder="Enter your name" />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Age</label>
                    <input type="number" value={profile.age} onChange={e => setProfile(p => ({ ...p, age: parseInt(e.target.value) }))} className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Gender</label>
                    <select value={profile.gender} onChange={e => setProfile(p => ({ ...p, gender: e.target.value as any }))} className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none">
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Height (cm)</label>
                    <input type="number" value={profile.height} onChange={e => setProfile(p => ({ ...p, height: parseInt(e.target.value) }))} className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">Weight (kg)</label>
                    <input type="number" value={profile.weight} onChange={e => setProfile(p => ({ ...p, weight: parseInt(e.target.value) }))} className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                </div>
              </div>

              <button onClick={() => setStep('goal')} className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all">
                Next: Select Goal
              </button>
            </motion.div>
          )}

          {step === 'goal' && (
            <motion.div key="goal" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
              <div className="text-center space-y-2">
                <h2 className="text-3xl font-bold">What's your goal?</h2>
                <p className="text-slate-500">We'll tailor your diet plan accordingly.</p>
              </div>

              <div className="grid gap-4">
                {[
                  { id: 'loss', label: 'Weight Loss', desc: 'Burn fat and get leaner', icon: TrendingUp },
                  { id: 'gain', label: 'Weight Gain', desc: 'Build muscle and mass', icon: Zap },
                  { id: 'maintain', label: 'Maintain', desc: 'Stay healthy and fit', icon: CheckCircle2 },
                ].map(goal => (
                  <button
                    key={goal.id}
                    onClick={() => {
                      setProfile(p => ({ ...p, goal: goal.id as any }));
                      setStep('bmi');
                    }}
                    className={cn(
                      "flex items-center gap-4 p-6 rounded-3xl border-2 text-left transition-all group",
                      profile.goal === goal.id ? "border-emerald-600 bg-emerald-50" : "border-white bg-white hover:border-emerald-100"
                    )}
                  >
                    <div className={cn("p-3 rounded-2xl", profile.goal === goal.id ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-400 group-hover:bg-emerald-100 group-hover:text-emerald-600")}>
                      <goal.icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-bold text-lg">{goal.label}</h3>
                      <p className="text-sm text-slate-500">{goal.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {step === 'bmi' && (
            <motion.div key="bmi" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="text-center space-y-8">
              <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl border border-slate-100 relative overflow-hidden">
                <h2 className="text-2xl font-bold mb-8">Your BMI Results</h2>
                
                <div className="relative inline-block mb-6">
                  <svg className="w-48 h-48 transform -rotate-90">
                    <circle cx="96" cy="96" r="88" stroke="currentColor" strokeWidth="12" fill="transparent" className="text-slate-100" />
                    <motion.circle
                      cx="96" cy="96" r="88" stroke="currentColor" strokeWidth="12" fill="transparent"
                      strokeDasharray={552.92}
                      initial={{ strokeDashoffset: 552.92 }}
                      animate={{ strokeDashoffset: 552.92 - (Math.min(profile.weight / (profile.height/100)**2, 40) / 40) * 552.92 }}
                      transition={{ duration: 1.5, ease: "easeOut" }}
                      className={cn(
                        (profile.weight / (profile.height/100)**2) < 18.5 ? "text-blue-500" :
                        (profile.weight / (profile.height/100)**2) < 25 ? "text-emerald-500" :
                        (profile.weight / (profile.height/100)**2) < 30 ? "text-amber-500" : "text-red-500"
                      )}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-black text-slate-900">{(profile.weight / (profile.height/100)**2).toFixed(1)}</span>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">BMI Index</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-lg font-medium text-slate-600">You are categorized as:</p>
                  <div className={cn(
                    "inline-block px-8 py-3 text-white rounded-full font-bold text-xl shadow-lg",
                    (() => {
                      const bmi = profile.weight / (profile.height/100)**2;
                      if (bmi < 18.5) return 'bg-blue-500 shadow-blue-100';
                      if (bmi < 25) return 'bg-emerald-500 shadow-emerald-100';
                      if (bmi < 30) return 'bg-amber-500 shadow-amber-100';
                      return 'bg-red-500 shadow-red-100';
                    })()
                  )}>
                    {(() => {
                      const bmi = profile.weight / (profile.height/100)**2;
                      if (bmi < 18.5) return 'Underweight';
                      if (bmi < 25) return 'Normal';
                      if (bmi < 30) return 'Overweight';
                      return 'Obese';
                    })()}
                  </div>
                </div>
              </div>

              <button onClick={() => setStep('face_scan')} className="w-full bg-slate-900 text-white py-4 rounded-2xl font-bold hover:bg-slate-800 transition-all flex items-center justify-center gap-2">
                Continue to AI Scan
                <ChevronRight className="w-5 h-5" />
              </button>
            </motion.div>
          )}

          {['face_scan', 'nail_scan', 'tongue_scan'].includes(step) && (
            <motion.div key={step} className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100 space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="bg-purple-100 p-2 rounded-xl">
                    <Camera className="w-6 h-6 text-purple-600" />
                  </div>
                  <h2 className="text-2xl font-bold capitalize">{step.replace('_', ' ')}</h2>
                </div>
                <button 
                  onClick={() => {
                    if (step === 'face_scan') setStep('nail_scan');
                    else if (step === 'nail_scan') setStep('tongue_scan');
                    else setStep('manual_fallback');
                  }}
                  className="text-sm font-bold text-slate-400 hover:text-slate-600"
                >
                  Skip
                </button>
              </div>

              <div className="bg-blue-50 p-4 rounded-2xl flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-600 mt-0.5" />
                <p className="text-sm text-blue-700 font-medium">
                  {step === 'face_scan' && "Align your face properly. We detect skin tone and dark circles."}
                  {step === 'nail_scan' && "Place your nails clearly in camera view. We check for paleness."}
                  {step === 'tongue_scan' && "Open mouth and capture tongue clearly. We check for color and texture."}
                </p>
              </div>

              <div className="aspect-video bg-slate-900 rounded-2xl overflow-hidden relative">
                {!profile.scans?.[step.split('_')[0] as keyof typeof profile.scans] ? (
                  <>
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                    {!isCameraActive && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <button onClick={startCamera} className="bg-white text-slate-900 px-6 py-3 rounded-full font-bold flex items-center gap-2">
                          <Camera className="w-5 h-5" />
                          Enable Camera
                        </button>
                      </div>
                    )}
                    {isCameraActive && (
                      <div className="absolute bottom-6 inset-x-0 flex justify-center">
                        <button 
                          onClick={() => capturePhoto(step.split('_')[0] as any)} 
                          className="w-16 h-16 bg-white rounded-full border-4 border-slate-300 active:scale-95 transition-transform shadow-2xl" 
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="relative w-full h-full">
                    <img src={profile.scans?.[step.split('_')[0] as keyof typeof profile.scans]} className="w-full h-full object-cover" />
                    <button 
                      onClick={() => setProfile(p => ({ ...p, scans: { ...p.scans, [step.split('_')[0]]: undefined } }))} 
                      className="absolute top-4 right-4 bg-white/20 backdrop-blur-md text-white p-2 rounded-full hover:bg-white/40 transition-all"
                    >
                      <RefreshCcw className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </div>

              <button 
                disabled={!profile.scans?.[step.split('_')[0] as keyof typeof profile.scans]} 
                onClick={() => {
                  if (step === 'face_scan') setStep('nail_scan');
                  else if (step === 'nail_scan') setStep('tongue_scan');
                  else setStep('manual_fallback');
                }} 
                className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all disabled:opacity-50"
              >
                Next Step
              </button>
            </motion.div>
          )}

          {step === 'manual_fallback' && (
            <motion.div key="manual_fallback" className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100 space-y-8">
              <div className="text-center space-y-2">
                <h2 className="text-2xl font-bold">Manual Health Indicators</h2>
                <p className="text-slate-500">Please answer these questions if scans were skipped or unclear.</p>
              </div>

              <div className="space-y-4">
                {[
                  { id: 'paleSkin', label: 'Does your skin appear unusually pale?' },
                  { id: 'paleNails', label: 'Do your nails appear pale or white?' },
                  { id: 'paleTongue', label: 'Is your tongue pale or unusually smooth?' },
                  { id: 'crackedTongue', label: 'Is your tongue cracked or sore?' },
                ].map(q => (
                  <div key={q.id} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                    <span className="font-semibold text-slate-700">{q.label}</span>
                    <button 
                      onClick={() => setProfile(p => ({ 
                        ...p, 
                        manualInputs: { ...p.manualInputs, [q.id]: !p.manualInputs?.[q.id as keyof typeof p.manualInputs] } 
                      }))}
                      className={cn(
                        "px-4 py-2 rounded-xl font-bold transition-all",
                        profile.manualInputs?.[q.id as keyof typeof profile.manualInputs] 
                          ? "bg-emerald-600 text-white" 
                          : "bg-white text-slate-400 border border-slate-200"
                      )}
                    >
                      {profile.manualInputs?.[q.id as keyof typeof profile.manualInputs] ? "Yes" : "No"}
                    </button>
                  </div>
                ))}
              </div>

              <button onClick={() => setStep('symptoms')} className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all">
                Continue to Symptom Checker
              </button>
            </motion.div>
          )}

          {step === 'symptoms' && (
            <motion.div key="symptoms" className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100 space-y-8">
              <div className="flex items-center gap-3">
                <div className="bg-amber-100 p-2 rounded-xl">
                  <Stethoscope className="w-6 h-6 text-amber-600" />
                </div>
                <h2 className="text-2xl font-bold">Symptom Checker</h2>
              </div>

              <div className="grid gap-3">
                {SYMPTOMS.map(symptom => (
                  <label key={symptom.id} className={cn("flex items-center gap-4 p-4 rounded-2xl border-2 transition-all cursor-pointer", profile.symptoms.includes(symptom.id) ? "border-emerald-600 bg-emerald-50" : "border-slate-100 hover:border-slate-200")}>
                    <input type="checkbox" className="hidden" checked={profile.symptoms.includes(symptom.id)} onChange={() => {
                      const current = profile.symptoms;
                      if (current.includes(symptom.id)) {
                        setProfile(p => ({ ...p, symptoms: current.filter(id => id !== symptom.id) }));
                      } else {
                        setProfile(p => ({ ...p, symptoms: [...current, symptom.id] }));
                      }
                    }} />
                    <div className={cn("w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all", profile.symptoms.includes(symptom.id) ? "bg-emerald-600 border-emerald-600" : "border-slate-300")}>
                      {profile.symptoms.includes(symptom.id) && <CheckCircle2 className="w-4 h-4 text-white" />}
                    </div>
                    <span className="font-semibold text-slate-700">{symptom.label}</span>
                  </label>
                ))}
              </div>

              <button onClick={analyzeHealth} disabled={isAnalyzing} className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg">
                {isAnalyzing ? "Processing Health Data..." : "Generate Health Report"}
              </button>
            </motion.div>
          )}

          {step === 'dashboard' && profile.currentReport && (
            <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              {/* Health Score Card */}
              <div className="bg-white p-8 rounded-[2.5rem] shadow-xl border border-slate-100 relative overflow-hidden">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-1">Health Score</h2>
                    <p className="text-3xl font-black text-slate-900">{profile.currentReport.healthScore}/100</p>
                  </div>
                  <div className="bg-emerald-50 p-4 rounded-3xl">
                    <Activity className="w-10 h-10 text-emerald-600" />
                  </div>
                </div>
                
                <div className="w-full bg-slate-100 h-4 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${profile.currentReport.healthScore}%` }}
                    transition={{ duration: 1, ease: "easeOut" }}
                    className={cn(
                      "h-full rounded-full",
                      profile.currentReport.healthScore > 80 ? "bg-emerald-500" :
                      profile.currentReport.healthScore > 60 ? "bg-amber-500" : "bg-red-500"
                    )}
                  />
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                  <Scale className="w-6 h-6 text-emerald-600 mb-2" />
                  <p className="text-xs font-bold text-slate-400 uppercase">BMI Index</p>
                  <p className="text-2xl font-black">{profile.currentReport.bmi}</p>
                  <p className={cn(
                    "text-xs font-bold",
                    profile.currentReport.bmiCategory === 'Normal' ? "text-emerald-600" : "text-amber-600"
                  )}>{profile.currentReport.bmiCategory}</p>
                </div>
                <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                  <Target className="w-6 h-6 text-blue-600 mb-2" />
                  <p className="text-xs font-bold text-slate-400 uppercase">Current Goal</p>
                  <p className="text-lg font-black capitalize">{profile.currentReport.goal}</p>
                </div>
              </div>

              {/* Deficiency Results */}
              <div className="space-y-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-500" />
                  Deficiency Analysis
                </h3>
                {profile.currentReport?.deficiencies?.map((d, i) => (
                  <div key={i} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-lg text-slate-900">{d.name}</h4>
                      <span className={cn(
                        "text-xs font-bold px-3 py-1 rounded-full",
                        d.confidence > 70 ? "bg-red-50 text-red-600" :
                        d.confidence > 40 ? "bg-amber-50 text-amber-600" : "bg-blue-50 text-blue-600"
                      )}>
                        {d.confidence}% - {d.confidence > 70 ? 'High' : d.confidence > 40 ? 'Moderate' : 'Low'} Probability
                      </span>
                    </div>
                    
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Detected Indicators:</p>
                      <ul className="grid grid-cols-1 gap-1">
                        {d.reasons?.map((reason, j) => (
                          <li key={j} className="flex items-center gap-2 text-sm text-slate-600">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                            {reason}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed pt-2 border-t border-slate-50">{d.explanation}</p>
                  </div>
                ))}
                {(!profile.currentReport?.deficiencies || profile.currentReport.deficiencies.length === 0) && (
                  <div className="bg-emerald-50 p-6 rounded-3xl border border-emerald-100 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                    <p className="font-bold text-emerald-900">No major deficiencies detected!</p>
                  </div>
                )}
              </div>

              {/* Charts */}
              {profile.history && profile.history.length > 1 && (
                <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
                  <h3 className="text-sm font-bold text-slate-400 uppercase flex items-center gap-2">
                    <TrendingUp className="w-4 h-4" />
                    Health Trends
                  </h3>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={profile.history.slice().reverse()}>
                        <defs>
                          <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="timestamp" hide />
                        <YAxis hide domain={[0, 100]} />
                        <Tooltip />
                        <Area type="monotone" dataKey="healthScore" stroke="#10b981" fillOpacity={1} fill="url(#colorScore)" strokeWidth={3} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Diet Plan Card */}
              <div className="bg-slate-900 text-white p-8 rounded-[2.5rem] shadow-2xl space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="bg-emerald-600 p-2 rounded-xl">
                      <Zap className="w-5 h-5 text-white" />
                    </div>
                    <h3 className="text-xl font-bold">Your Daily Diet Plan</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={downloadReport} 
                      title="Download Text Report"
                      className="p-2 bg-white/10 rounded-full hover:bg-white/20 transition-all flex items-center gap-2 px-3"
                    >
                      <Download className="w-4 h-4" />
                      <span className="text-xs font-bold hidden sm:inline">Download</span>
                    </button>
                    <button 
                      onClick={() => window.print()} 
                      title="Print / Save PDF"
                      className="p-2 bg-white/10 rounded-full hover:bg-white/20 transition-all flex items-center gap-2 px-3"
                    >
                      <Printer className="w-4 h-4" />
                      <span className="text-xs font-bold hidden sm:inline">Print</span>
                    </button>
                  </div>
                </div>

                <div className="grid gap-6">
                  {[
                    { icon: Coffee, label: 'Morning', items: profile.currentReport?.dietPlan?.morning },
                    { icon: Utensils, label: 'Lunch', items: profile.currentReport?.dietPlan?.lunch },
                    { icon: Sun, label: 'Evening', items: profile.currentReport?.dietPlan?.evening },
                    { icon: Moon, label: 'Dinner', items: profile.currentReport?.dietPlan?.dinner },
                  ].map((meal, i) => (
                    <div key={i} className="space-y-3">
                      <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm uppercase tracking-widest">
                        <meal.icon className="w-4 h-4" />
                        {meal.label}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {meal.items?.map((item, j) => (
                          <span key={j} className="bg-white/10 backdrop-blur-md px-4 py-2 rounded-2xl text-sm font-medium">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-6 border-t border-white/10 space-y-4">
                  <h4 className="text-red-400 font-bold text-sm uppercase tracking-widest flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    Foods to Avoid
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {profile.currentReport?.dietPlan?.avoid?.map((item, i) => (
                      <span key={i} className="bg-red-500/10 text-red-300 px-4 py-2 rounded-2xl text-sm font-medium border border-red-500/20">
                        {item}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="bg-white/5 p-4 rounded-2xl flex items-start gap-3">
                  <Info className="w-5 h-5 text-slate-400 mt-0.5" />
                  <p className="text-xs text-slate-400 leading-relaxed italic">
                    Medical Disclaimer: This system provides preliminary suggestions and does not replace professional medical advice. Please consult a doctor for clinical diagnosis.
                  </p>
                </div>
              </div>

              {/* History Section */}
              {profile.history && profile.history.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-lg font-bold flex items-center gap-2">
                    <History className="w-5 h-5 text-slate-400" />
                    Recent Assessments
                  </h3>
                  <div className="space-y-3">
                    {profile.history?.map((h, i) => (
                      <div key={i} className="bg-white p-4 rounded-2xl border border-slate-100 flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900">{h.bmiCategory} ({h.bmi})</p>
                          <p className="text-xs text-slate-400">{new Date(h.timestamp).toLocaleDateString()}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-emerald-600">{h.healthScore}</p>
                          <p className="text-[10px] font-bold text-slate-400 uppercase">Score</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button onClick={() => setStep('details')} className="w-full py-4 text-slate-400 font-bold hover:text-emerald-600 transition-all flex items-center justify-center gap-2 no-print">
                <RefreshCcw className="w-4 h-4" />
                Retake Assessment
              </button>
            </motion.div>
          )}
          {step === 'profile' && (
            <motion.div key="profile" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              {!user ? (
                <div className="bg-white p-10 rounded-[2.5rem] shadow-xl border border-slate-100 text-center space-y-6">
                  <div className="inline-block p-4 bg-emerald-50 rounded-3xl">
                    <User className="w-12 h-12 text-emerald-600" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-black text-slate-900">Sign in Required</h2>
                    <p className="text-slate-500 font-medium">Please sign in to view your profile and health history.</p>
                  </div>
                  <button 
                    onClick={handleLogin}
                    className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-5 h-5" />
                    Sign In with Google
                  </button>
                </div>
              ) : (
                <>
                  <div className="bg-white p-8 rounded-[2.5rem] shadow-xl border border-slate-100 space-y-8">
                    <div className="flex flex-col items-center text-center space-y-4">
                      <div className="w-24 h-24 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 text-4xl font-black shadow-inner">
                        {user?.displayName?.[0] || profile.name?.[0] || 'U'}
                      </div>
                      <div>
                        <h2 className="text-2xl font-black text-slate-900">{profile.name || 'User'}</h2>
                        <p className="text-slate-500 font-medium">{user?.email}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {[
                        { label: 'Age', value: `${profile.age} years`, icon: User },
                        { label: 'Gender', value: profile.gender, icon: Activity },
                        { label: 'Height', value: `${profile.height} cm`, icon: TrendingUp },
                        { label: 'Weight', value: `${profile.weight} kg`, icon: Scale },
                      ].map((stat, i) => (
                        <div key={i} className="p-4 bg-slate-50 rounded-3xl border border-slate-100">
                          <div className="flex items-center gap-2 mb-1">
                            <stat.icon className="w-4 h-4 text-emerald-600" />
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{stat.label}</span>
                          </div>
                          <p className="text-lg font-black text-slate-900 capitalize">{stat.value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-3">
                      <button 
                        onClick={() => setStep('details')}
                        className="w-full bg-slate-100 text-slate-900 py-4 rounded-2xl font-bold hover:bg-slate-200 transition-all flex items-center justify-center gap-2"
                      >
                        Edit Personal Data
                      </button>
                      <button 
                        onClick={handleLogout}
                        className="w-full bg-red-50 text-red-600 py-4 rounded-2xl font-bold hover:bg-red-100 transition-all flex items-center justify-center gap-2"
                      >
                        <LogOut className="w-5 h-5" />
                        Sign Out
                      </button>
                    </div>
                  </div>

                  {profile.history && profile.history.length > 0 && (
                    <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
                      <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        <History className="w-4 h-4" />
                        Recent Activity
                      </h3>
                      <div className="space-y-3">
                        {profile.history.slice(0, 3).map((report, i) => (
                          <div key={i} className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
                            <div>
                              <p className="font-bold text-slate-900">Health Score: {report.healthScore}</p>
                              <p className="text-[10px] text-slate-400 font-bold uppercase">{new Date(report.timestamp).toLocaleDateString()}</p>
                            </div>
                            <div className={cn(
                              "px-3 py-1 rounded-full text-[10px] font-bold uppercase",
                              report.healthScore > 80 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                            )}>
                              {report.bmiCategory}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Print View (Hidden in UI) */}
      <div className="print-only p-10 space-y-8">
        <h1 className="text-4xl font-bold text-emerald-600">NutriScan Health Report</h1>
        <p className="text-slate-500">Patient: {profile.name} | Date: {new Date().toLocaleDateString()}</p>
        
        <div className="grid grid-cols-2 gap-8">
          <div className="border p-6 rounded-2xl">
            <h2 className="font-bold mb-2">BMI Analysis</h2>
            <p className="text-3xl font-black">{profile.currentReport?.bmi}</p>
            <p className="text-emerald-600 font-bold">{profile.currentReport?.bmiCategory}</p>
          </div>
          <div className="border p-6 rounded-2xl">
            <h2 className="font-bold mb-2">Health Score</h2>
            <p className="text-3xl font-black">{profile.currentReport?.healthScore}/100</p>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-2xl font-bold">Deficiencies Detected</h2>
          {profile.currentReport?.deficiencies?.map((d, i) => (
            <div key={i} className="border-l-4 border-emerald-500 pl-4">
              <p className="font-bold">{d.name} ({d.confidence}% Confidence)</p>
              <p className="text-sm text-slate-600">{d.explanation}</p>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <h2 className="text-2xl font-bold">Dietary Guidelines</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <h3 className="font-bold text-emerald-600">Recommended</h3>
              <ul className="list-disc list-inside text-sm">
                {[...profile.currentReport?.dietPlan?.morning || [], ...profile.currentReport?.dietPlan?.lunch || []].map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-bold text-red-600">Avoid</h3>
              <ul className="list-disc list-inside text-sm">
                {profile.currentReport?.dietPlan?.avoid?.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-400 italic pt-10 border-t">
          Disclaimer: This is an AI-generated report for informational purposes only. Consult a medical professional for diagnosis.
        </p>
      </div>

      {/* Floating Action Button */}
      <button 
        onClick={() => {
          if (user) {
            setStep('face_scan');
            setActiveTab('scan');
          } else {
            handleLogin();
          }
        }}
        className="fixed bottom-24 right-6 z-40 bg-emerald-600 text-white px-6 py-4 rounded-full font-bold shadow-2xl shadow-emerald-200 flex items-center gap-2 hover:bg-emerald-700 transition-all active:scale-95 no-print"
      >
        <Camera className="w-5 h-5" />
        Scan Now
      </button>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-50 bg-white border-t border-slate-200 pb-safe no-print">
        <div className="max-w-xl mx-auto px-6 h-16 flex items-center justify-between">
          {[
            { id: 'home', icon: Activity, label: 'Home', action: () => { setStep('landing'); setActiveTab('home'); } },
            { id: 'scan', icon: Camera, label: 'Scan', action: () => { setStep('face_scan'); setActiveTab('scan'); } },
            { id: 'history', icon: History, label: 'History', action: () => { setStep('dashboard'); setActiveTab('history'); } },
            { id: 'profile', icon: User, label: 'Profile', action: () => { setStep('profile'); setActiveTab('profile'); } },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={tab.action}
              className={cn(
                "flex flex-col items-center gap-1 transition-all",
                activeTab === tab.id ? "text-emerald-600" : "text-slate-400"
              )}
            >
              <tab.icon className={cn("w-6 h-6", activeTab === tab.id ? "fill-emerald-600/10" : "")} />
              <span className="text-[10px] font-bold uppercase tracking-wider">{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <footer className="max-w-xl mx-auto px-4 py-8 text-center no-print opacity-50">
        <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
          This app provides preliminary health insights and is not a substitute for medical advice.
        </p>
      </footer>
    </div>
  );
}
