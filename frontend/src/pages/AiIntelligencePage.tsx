import React, { useEffect, useState } from 'react';
import {
  Bot,
  Camera,
  CheckCircle2,
  CopyCheck,
  FileText,
  Languages,
  MessageSquare,
  Send,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  DEMO_DEMAND_PREDICTION,
  DEMO_IMAGES,
  DEMO_SITUATION_SUMMARY,
  DEMO_SMART_MATCHES,
} from '../data/demoData';
import { DISTRICT_COORDS, DISTRICT_NAMES } from '../data/districts';
import { lifegridFlaskApi } from '../services/lifegridApi';
import { WorkspaceShell } from '../components/WorkspaceShell';
import {
  AlertBanner,
  ResilientImage,
  SeverityText,
  formatCategoryLabel,
} from '../components/SharedUi';
import {
  AiBilingualTranslation,
  AiChatMessage,
  AiClassificationResult,
  AiDemandPredictionRow,
  AiDuplicateCandidate,
  AiImageAnalysisResult,
  AiSituationSummary,
  AiSmartMatchSuggestion,
} from '../types/lifegrid';

type AiModuleId =
  | 'classification'
  | 'duplicates'
  | 'summary'
  | 'demand'
  | 'matching'
  | 'bilingual'
  | 'vision'
  | 'chat';

const AI_MODULES: {
  id: AiModuleId;
  label: string;
  endpoint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'classification', label: 'Incident Classification', endpoint: 'POST /ai/classify', icon: Sparkles },
  { id: 'duplicates', label: 'Duplicate Suggestions', endpoint: 'POST /ai/duplicates', icon: CopyCheck },
  { id: 'summary', label: 'Situation Summaries', endpoint: 'POST /ai/situation-summary', icon: FileText },
  { id: 'demand', label: 'Demand Prediction', endpoint: 'POST /ai/demand-prediction', icon: TrendingUp },
  { id: 'matching', label: 'Smart Resource Match', endpoint: 'POST /ai/smart-match', icon: Users },
  { id: 'bilingual', label: 'Kannada–English Assist', endpoint: 'POST /ai/translate', icon: Languages },
  { id: 'vision', label: 'Image Report Assist', endpoint: 'POST /ai/analyze-image', icon: Camera },
  { id: 'chat', label: 'Conversational Copilot', endpoint: 'POST /ai/chat', icon: MessageSquare },
];

const KANNADA_PHRASE_BANK: Record<string, { kn: string; en: string; translit: string }> = {
  flood: {
    kn: 'ನಮ್ಮ ಬಡಾವಣೆಯಲ್ಲಿ ಮಳೆ ನೀರು 4 ಅಡಿ ತುಂಬಿದೆ. ವೃದ್ಧರು ಮತ್ತು ಮಕ್ಕಳಿಗೆ ಕುಡಿಯುವ ನೀರು ಬೇಕು.',
    en: 'Rainwater has flooded our neighbourhood up to 4 feet. Elderly residents and children urgently need drinking water.',
    translit: 'Namma badavaneyalli male neeru 4 adi tumbide. Vriddharu mattu makkalige kudiyuva neeru beku.',
  },
  medical: {
    kn: 'ಪಣಂಬೂರು ಶಿಬಿರದಲ್ಲಿ ಜ್ವರ ಮತ್ತು ಉಸಿರಾಟದ ತೊಂದರೆಯ ರೋಗಿಗಳಿಗೆ ತುರ್ತು ವೈದ್ಯಕೀಯ ನೆರವು ಬೇಕಾಗಿದೆ.',
    en: 'Urgent medical triage required for patients with fever and breathing distress at Panambur shelter.',
    translit: 'Panambur shibiradalli jvara mattu usiratada tondareya rogigallige turtu vaidyakiya neravu bekagide.',
  },
  road: {
    kn: 'ಮರ ಬಿದ್ದು ಮುಖ್ಯ ರಸ್ತೆ ಸಂಪೂರ್ಣ ಬಂದ್ ಆಗಿದೆ, ಆಂಬ್ಯುಲೆನ್ಸ್ ಸಂಚಾರಕ್ಕೆ ತೊಂದರೆಯಾಗಿದೆ.',
    en: 'A fallen tree has completely blocked the main road, obstructing ambulance movement.',
    translit: 'Mara biddu mukhya raste sampurna band agide, ambulance sancharakke tondareyagide.',
  },
};

export const AiIntelligencePage: React.FC = () => {
  const {
    apiConfig,
    incidents,
    user,
    assignVolunteerToIncident,
    setSelectedIncidentId,
    setIncidentDraft,
    navigate,
  } = useApp();

  const [activeModule, setActiveModule] = useState<AiModuleId>('classification');
  const [busy, setBusy] = useState(false);
  const [moduleError, setModuleError] = useState<string | null>(null);

  // 1. Classification state
  const [classifyText, setClassifyText] = useState(
    'Heavy waterlogging near Bellandur lake road, two ambulances stuck behind fallen rain tree and electric pole.'
  );
  const [classifyResult, setClassifyResult] = useState<AiClassificationResult | null>(null);

  // 2. Duplicates state
  const [dupTitle, setDupTitle] = useState(
    'Tree uprooted blocking Bellandur Outer Ring Road service lane'
  );
  const [dupDescription, setDupDescription] = useState('');
  const [dupDistrict, setDupDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [dupResult, setDupResult] = useState<AiDuplicateCandidate[] | null>(null);

  // 3. Situation summary state
  const [summaryDistrict, setSummaryDistrict] = useState('Karnataka Multi-District Corridor');
  const [summaryWindow, setSummaryWindow] = useState<number>(24);
  const [summaryData, setSummaryData] = useState<AiSituationSummary | null>(() =>
    apiConfig.mode === 'demo' ? DEMO_SITUATION_SUMMARY : null
  );

  // 4. Demand prediction state
  const [horizonHours, setHorizonHours] = useState<24 | 72>(24);
  const [demandRows, setDemandRows] = useState<AiDemandPredictionRow[]>(() =>
    apiConfig.mode === 'demo' ? DEMO_DEMAND_PREDICTION : []
  );

  // 5. Smart matching state
  const [smartMatches, setSmartMatches] = useState<AiSmartMatchSuggestion[]>(() =>
    apiConfig.mode === 'demo' ? DEMO_SMART_MATCHES : []
  );

  // 6. Bilingual assistant state
  const [sourceLang, setSourceLang] = useState<'kn' | 'en'>('kn');
  const [bilingualInput, setBilingualInput] = useState(KANNADA_PHRASE_BANK.flood.kn);
  const [bilingualOutput, setBilingualOutput] = useState<AiBilingualTranslation | null>(null);

  // 7. Image report assistance state
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>(DEMO_IMAGES.roadblockIncident);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageAnalysis, setImageAnalysis] = useState<AiImageAnalysisResult | null>(null);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);

  // 8. Conversational AI state
  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>(() =>
    apiConfig.mode === 'demo'
      ? [
          {
            id: 'msg-init',
            sender: 'assistant',
            timestamp: new Date().toISOString(),
            text: 'Operational Copilot ready. Ask about active incident priorities, Kodagu water deficits, or unit dispatch readiness.',
            referencedIncidentIds: ['INC-2026-KA-0841', 'INC-2026-KA-0842'],
            isDemoOutput: true,
          },
        ]
      : [
          {
            id: 'msg-init-live',
            sender: 'assistant',
            timestamp: new Date().toISOString(),
            text: 'Operational Copilot ready (Flask Live Mode). Ask about active incidents, depot stock readiness, or priority response suggestions.',
          },
        ]
  );
  const [chatInput, setChatInput] = useState('');

  useEffect(() => {
    setModuleError(null);
    setClassifyResult(null);
    setDupResult(null);
    setBilingualOutput(null);
    setImageAnalysis(null);
    setDraftSavedNotice(null);

    if (apiConfig.mode === 'demo') {
      setSummaryData(DEMO_SITUATION_SUMMARY);
      setDemandRows(DEMO_DEMAND_PREDICTION);
      setSmartMatches(DEMO_SMART_MATCHES);
      setChatMessages([
        {
          id: 'msg-init',
          sender: 'assistant',
          timestamp: new Date().toISOString(),
          text: 'Operational Copilot ready. Ask about active incident priorities, Kodagu water deficits, or unit dispatch readiness.',
          referencedIncidentIds: ['INC-2026-KA-0841', 'INC-2026-KA-0842'],
          isDemoOutput: true,
        },
      ]);
    } else {
      setSummaryData(null);
      setDemandRows([]);
      setSmartMatches([]);
      setChatMessages([
        {
          id: 'msg-init-live',
          sender: 'assistant',
          timestamp: new Date().toISOString(),
          text: 'Operational Copilot ready (Flask Live Mode). Ask about active incidents, depot stock readiness, or priority response suggestions.',
        },
      ]);
    }
  }, [apiConfig.mode]);

  const currentMeta = AI_MODULES.find((m) => m.id === activeModule)!;

  const handleClassify = async () => {
    setBusy(true);
    setModuleError(null);
    try {
      if (apiConfig.mode === 'live_flask') {
        const res = await lifegridFlaskApi.ai.classifyIncident(apiConfig, {
          text: classifyText,
          district: user?.district,
        });
        setClassifyResult(res);
      } else {
        const lower = classifyText.toLowerCase();
        const isMedical = lower.includes('ambulance') || lower.includes('insulin') || lower.includes('medical');
        const isRoad = lower.includes('tree') || lower.includes('road') || lower.includes('traffic');
        setClassifyResult({
          predictedCategory: isRoad ? 'road_obstruction' : isMedical ? 'medical_emergency' : 'flood_waterlogging',
          predictedSeverity: lower.includes('stuck') || lower.includes('urgent') ? 'critical' : 'high',
          confidence: 94,
          recommendedAgency: isRoad
            ? 'BBMP Civil Defence & Traffic Police'
            : isMedical
            ? '108 EMRI Mobile Trauma Unit'
            : 'Karnataka SDRF Boat Team',
          extractedEntities: ['Bellandur', 'Ambulance Corridor', 'Fallen Tree'],
          suggestedTitle: classifyText.slice(0, 68),
          isDemoOutput: true,
        });
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Classification request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateCheck = async () => {
    if (!dupTitle.trim() && !dupDescription.trim()) {
      setModuleError('Enter a report headline or description to check for duplicates.');
      return;
    }
    setBusy(true);
    setModuleError(null);
    const coords = DISTRICT_COORDS[dupDistrict] || { lat: 20.5937, lng: 78.9629 };
    try {
      if (apiConfig.mode === 'live_flask') {
        const res = await lifegridFlaskApi.ai.checkDuplicates(apiConfig, {
          title: dupTitle.trim(),
          description: (dupDescription || dupTitle).trim(),
          latitude: coords.lat,
          longitude: coords.lng,
        });
        setDupResult(res);
      } else {
        const first = incidents[0];
        setDupResult(
          first
            ? [
                {
                  incidentId: first.id,
                  referenceCode: first.referenceCode,
                  title: first.title,
                  district: first.district,
                  distanceKm: 0.4,
                  similarityScore: 92,
                  reason: 'Matches corridor coordinates (0.4 km radius) and rain-tree obstruction keywords.',
                },
              ]
            : []
        );
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Duplicate detection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSummary = async () => {
    setBusy(true);
    setModuleError(null);
    try {
      if (apiConfig.mode === 'live_flask') {
        const res = await lifegridFlaskApi.ai.getSituationSummary(apiConfig, {
          district: summaryDistrict,
          timeWindowHours: summaryWindow,
        });
        setSummaryData(res);
      } else {
        setSummaryData({
          ...DEMO_SITUATION_SUMMARY,
          district: summaryDistrict,
          timeWindowHours: summaryWindow,
          generatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Situation summary request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePredictDemand = async (nextHorizon: 24 | 72) => {
    setHorizonHours(nextHorizon);
    setBusy(true);
    setModuleError(null);
    try {
      if (apiConfig.mode === 'live_flask') {
        const rows = await lifegridFlaskApi.ai.predictDemand(apiConfig, {
          horizonHours: nextHorizon,
        });
        setDemandRows(rows);
      } else {
        const mult = nextHorizon === 72 ? 2.6 : 1;
        setDemandRows(
          DEMO_DEMAND_PREDICTION.map((row) => ({
            ...row,
            horizonHours: nextHorizon,
            drinkingWaterLitres: Math.round(row.drinkingWaterLitres * mult),
            medicalKits: Math.round(row.medicalKits * mult),
            dryRationPacks: Math.round(row.dryRationPacks * mult),
            tarpaulins: Math.round(row.tarpaulins * mult),
          }))
        );
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Demand forecast failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFetchSmartMatches = async () => {
    setBusy(true);
    setModuleError(null);
    try {
      if (apiConfig.mode === 'live_flask') {
        const rows = await lifegridFlaskApi.ai.matchResources(apiConfig);
        setSmartMatches(rows);
      } else {
        setSmartMatches(DEMO_SMART_MATCHES);
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Smart match request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveMatch = async (match: AiSmartMatchSuggestion) => {
    if (
      !window.confirm(
        `Approve advisory dispatch of ${match.suggestedVolunteerName} to "${match.incidentTitle}"?`
      )
    ) {
      return;
    }
    setBusy(true);
    setModuleError(null);
    try {
      await assignVolunteerToIncident(match.suggestedVolunteerId, match.incidentId);
      setSmartMatches((prev) =>
        prev.map((m) => (m.id === match.id ? { ...m, status: 'approved' } : m))
      );
    } catch (err) {
      setModuleError(
        err instanceof Error ? err.message : 'Failed to approve dispatch assignment.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTranslate = async () => {
    setBusy(true);
    setModuleError(null);
    const targetLang = sourceLang === 'kn' ? 'en' : 'kn';
    try {
      if (apiConfig.mode === 'live_flask') {
        const res = await lifegridFlaskApi.ai.translateAssistant(apiConfig, {
          text: bilingualInput,
          sourceLanguage: sourceLang,
          targetLanguage: targetLang,
        });
        setBilingualOutput(res);
      } else {
        const matched = Object.values(KANNADA_PHRASE_BANK).find(
          (p) => p.kn === bilingualInput.trim() || p.en === bilingualInput.trim()
        );
        setBilingualOutput({
          sourceLanguage: sourceLang,
          targetLanguage: targetLang,
          sourceText: bilingualInput,
          translatedText: matched
            ? sourceLang === 'kn'
              ? matched.en
              : matched.kn
            : sourceLang === 'kn'
            ? 'Emergency distress report translated to English for SEOC triage (Demonstration Preview — connect Flask /ai/translate for live NMT).'
            : 'ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಸಂದೇಶವನ್ನು ಕನ್ನಡಕ್ಕೆ ಅನುವಾದಿಸಲಾಗಿದೆ (ಡೆಮೊ ಪೂರ್ವವೀಕ್ಷಣೆ — ಲೈವ್ ಅನುವಾದಕ್ಕಾಗಿ Flask /ai/translate ಸಂಪರ್ಕಿಸಿ).',
          transliteration: matched?.translit,
          urgencyDetected: 'high',
          isDemoOutput: true,
        });
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Translation request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeImage = async () => {
    setBusy(true);
    setModuleError(null);
    setDraftSavedNotice(null);
    try {
      if (apiConfig.mode === 'live_flask') {
        const fd = new FormData();
        if (selectedFile) {
          fd.append('image', selectedFile);
        } else {
          fd.append('imageUrl', selectedImageUrl);
        }
        const res = await lifegridFlaskApi.ai.analyzeImage(apiConfig, fd);
        setImageAnalysis(res);
      } else {
        const isFlood = selectedImageUrl.includes('flood');
        setImageAnalysis({
          detectedHazards: isFlood
            ? ['Standing floodwater', 'Residential lane inundation', 'Potable water need']
            : ['Uprooted tree canopy', 'Arterial lane blockage', 'Standing stormwater'],
          suggestedCategory: isFlood ? 'flood_waterlogging' : 'road_obstruction',
          suggestedSeverity: 'critical',
          accessibilityImpact: isFlood
            ? 'Light vehicles cannot pass; inflatable boat or 4x4 high-clearance truck required.'
            : 'Two lanes obstructed; ambulance bypass requires chainsaw clearance team.',
          draftDescription: isFlood
            ? 'Flooded residential street with community members requiring clean drinking water canisters and first-aid support.'
            : 'Large fallen rain tree blocking arterial road with surface waterlogging; municipal crew clearance needed.',
          confidence: 93,
          isDemoOutput: true,
        });
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Image analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendDraftToIncidentForm = () => {
    if (!imageAnalysis) return;
    setIncidentDraft({
      title: `Photo-assisted ${formatCategoryLabel(imageAnalysis.suggestedCategory)} report`,
      description: imageAnalysis.draftDescription,
      category: imageAnalysis.suggestedCategory,
      severity: imageAnalysis.suggestedSeverity,
      district: user?.district || 'Bengaluru Urban',
      imageUrl: selectedFile ? undefined : selectedImageUrl,
    });
    setDraftSavedNotice(
      'Draft sent to Incident Reporting form. Attach GPS location and submit when ready.'
    );
    navigate('incidents');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setBusy(true);
    setModuleError(null);

    try {
      if (apiConfig.mode === 'live_flask') {
        const reply = await lifegridFlaskApi.ai.chat(apiConfig, {
          message: text,
          role: user?.role || 'admin',
          district: user?.district || 'Karnataka',
        });
        setChatMessages((prev) => [...prev, reply]);
      } else {
        const critical = incidents.filter((i) => i.severity === 'critical');
        const replyText =
          text.toLowerCase().includes('kodagu') || text.toLowerCase().includes('water')
            ? `Kodagu Forward Relief Base is currently at 34% coverage (120 water canisters left against a 350 minimum). Recommended action: transfer 300 canisters from Mysuru Regional Reserve and maintain SDRF Boat Team B at Madikeri South (INC-2026-KA-0842).`
            : `There are currently ${critical.length} critical active incidents across Bengaluru Urban and Kodagu. Highest priority dispatch matches are Dr. Ayesha Siddiqui for Panambur medical shelter (19 min ETA) and Suresh Gowda for Nanjangud PHC generator backup.`;
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            sender: 'assistant',
            text: replyText,
            timestamp: new Date().toISOString(),
            referencedIncidentIds: critical.map((c) => c.referenceCode),
            isDemoOutput: true,
          },
        ]);
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              Decision Intelligence ·{' '}
              {apiConfig.mode === 'live_flask'
                ? 'Advisory Support · Human Approval Required'
                : 'Development Preview · Local Demonstration Data'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-950 mt-1">
              AI Intelligence Dashboard
            </h1>
          </div>
          {import.meta.env.DEV && user?.role === 'admin' && (
            <span className="font-mono text-xs text-slate-500">
              Endpoint: {currentMeta.endpoint}
            </span>
          )}
        </div>

        {/* 8-Module Navigation Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {AI_MODULES.map((mod) => {
            const Icon = mod.icon;
            const active = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setActiveModule(mod.id);
                  setModuleError(null);
                }}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-navy-900 border-navy-900 text-white'
                    : 'bg-white border-slate-200 text-navy-900 hover:border-teal-600'
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${active ? 'text-teal-300' : 'text-teal-700'}`}
                  aria-hidden="true"
                />
                <span className="block text-xs font-semibold mt-2 leading-snug">
                  {mod.label}
                </span>
              </button>
            );
          })}
        </div>

        {moduleError && (
          <AlertBanner
            tone="error"
            message={moduleError}
            onDismiss={() => setModuleError(null)}
          />
        )}

        {/* Module 1: Incident Classification */}
        {activeModule === 'classification' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-navy-950">
                Automated Incident Classification & Agency Routing
              </h2>
              <p className="text-xs text-slate-600">
                Extracts hazard category, severity tier, location entities, and recommended Indian
                response agency from unstructured citizen messages.
              </p>
              <textarea
                rows={4}
                value={classifyText}
                onChange={(e) => setClassifyText(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={handleClassify}
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60"
              >
                {busy ? 'Classifying...' : 'Run Classification'}
              </button>
            </div>

            <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-5">
              {classifyResult ? (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <span className="font-semibold text-navy-900">
                      {classifyResult.isDemoOutput
                        ? 'Demonstration Classification'
                        : classifyResult.provider === 'gemini'
                        ? 'Gemini AI Recommendation (Advisory)'
                        : 'Heuristic Fallback (Advisory)'}
                    </span>
                    <span className="font-mono font-semibold text-teal-700 tabular-nums">
                      Confidence: {classifyResult.confidence}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className="text-slate-500 block">Category</span>
                      <span className="font-semibold text-navy-950 mt-0.5 block">
                        {formatCategoryLabel(classifyResult.predictedCategory)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Severity</span>
                      <div className="mt-0.5">
                        <SeverityText severity={classifyResult.predictedSeverity} />
                      </div>
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Suggested Headline</span>
                    <span className="font-medium text-navy-950 mt-0.5 block">
                      {classifyResult.suggestedTitle}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Recommended Agency</span>
                    <span className="font-semibold text-teal-800 mt-0.5 block">
                      {classifyResult.recommendedAgency}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Extracted Entities</span>
                    <span className="text-navy-900 mt-0.5 block">
                      {classifyResult.extractedEntities.join(' · ')}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      Advisory only — human review required
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIncidentDraft({
                          title: classifyResult.suggestedTitle,
                          description: classifyText,
                          category: classifyResult.predictedCategory,
                          severity: classifyResult.predictedSeverity,
                          district: user?.district || 'Bengaluru Urban',
                        });
                        navigate('incidents');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                    >
                      Use in Incident Form
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Enter an incident report and click Run Classification to preview structured
                  triage output.
                </p>
              )}
            </div>
          </section>
        )}

        {/* Module 2: Duplicate Report Suggestions */}
        {activeModule === 'duplicates' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-navy-950">
                Duplicate Report Clustering Suggestions
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Prevents double-dispatching units when multiple citizens report the same corridor
                event.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <input
                type="text"
                value={dupTitle}
                onChange={(e) => setDupTitle(e.target.value)}
                placeholder="Incident headline to scan..."
                className="lg:col-span-5 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={dupDescription}
                onChange={(e) => setDupDescription(e.target.value)}
                placeholder="Optional field description..."
                className="lg:col-span-3 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                list="ai-dup-india-districts"
                value={dupDistrict}
                onChange={(e) => setDupDistrict(e.target.value)}
                aria-label="Scan district centroid"
                placeholder="Any Indian District"
                className="lg:col-span-2 px-3 py-2.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <datalist id="ai-dup-india-districts">
                {DISTRICT_NAMES.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
              <button
                type="button"
                onClick={handleDuplicateCheck}
                disabled={busy}
                className="lg:col-span-2 px-4 py-2.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap"
              >
                {busy ? 'Scanning...' : 'Scan Active Incidents'}
              </button>
            </div>

            {dupResult && (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {dupResult.length === 0 ? (
                  <p className="p-5 text-xs text-slate-600">
                    No spatial or semantic duplicate incidents found near {dupDistrict}.
                  </p>
                ) : (
                  dupResult.map((cand) => (
                    <div
                      key={cand.incidentId}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-mono text-xs text-teal-700 font-semibold">
                          {cand.referenceCode} · {cand.distanceKm} km away · {cand.similarityScore}% match
                        </p>
                        <h3 className="text-sm font-bold text-navy-950 mt-1">{cand.title}</h3>
                        <p className="text-xs text-slate-600 mt-1">{cand.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIncidentId(cand.incidentId);
                          navigate('incidents');
                        }}
                        className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-navy-900 rounded-lg shrink-0"
                      >
                        Inspect Incident
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        )}

        {/* Module 3: Situation Summaries */}
        {activeModule === 'summary' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Executive Situation Summaries
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Synthesizes multi-incident telemetry into shift-handover operational briefs
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  list="ai-summary-india-districts"
                  value={summaryDistrict}
                  onChange={(e) => setSummaryDistrict(e.target.value)}
                  aria-label="Summary region or district"
                  placeholder="Any Indian District or All Active"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-full sm:w-56"
                />
                <datalist id="ai-summary-india-districts">
                  <option value="Karnataka Multi-District Corridor" />
                  <option value="All India Active Districts" />
                  {DISTRICT_NAMES.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
                <select
                  value={summaryWindow}
                  onChange={(e) => setSummaryWindow(Number(e.target.value))}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={6}>Last 6 Hours</option>
                  <option value={24}>Last 24 Hours</option>
                </select>
                <button
                  type="button"
                  onClick={handleGenerateSummary}
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                >
                  {busy ? 'Refreshing...' : 'Refresh Brief'}
                </button>
              </div>
            </div>

            {summaryData ? (
              <div className="space-y-4">
                <h3 className="font-display text-base font-bold text-navy-950">
                  {summaryData.headline}
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {summaryData.operationalBrief}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <h4 className="text-xs font-semibold text-navy-950 mb-2">
                      Key Bottlenecks Identified
                    </h4>
                    <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                      {summaryData.keyBottlenecks.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-xl bg-teal-50/60 border border-teal-200">
                    <h4 className="text-xs font-semibold text-teal-900 mb-2">
                      Recommended Shift Directives
                    </h4>
                    <ul className="space-y-2 text-xs text-teal-900 list-disc pl-4">
                      {summaryData.recommendedDirectives.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select a district and time window, then click Refresh Brief to generate a live situation summary from your Flask database.
              </p>
            )}
          </section>
        )}

        {/* Module 4: Resource Demand Prediction */}
        {activeModule === 'demand' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Resource Demand Prediction
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Projected consumption across water, medical trauma kits, rations, and shelter
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => handlePredictDemand(24)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    horizonHours === 24 ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  24h Horizon
                </button>
                <button
                  type="button"
                  onClick={() => handlePredictDemand(72)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    horizonHours === 72 ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  72h Horizon
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-4 text-right">Drinking Water (L)</th>
                    <th className="py-3 px-4 text-right">Medical Kits</th>
                    <th className="py-3 px-4 text-right">Dry Ration Packs</th>
                    <th className="py-3 px-4 text-right">Tarpaulins</th>
                    <th className="py-3 px-4 text-right">Boats</th>
                    <th className="py-3 px-4 text-right">Model Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {demandRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                        {apiConfig.mode === 'live_flask'
                          ? 'Click 24h Horizon or 72h Horizon to compute demand projections from active database incidents and relief gap zones.'
                          : 'No demand prediction rows available.'}
                      </td>
                    </tr>
                  ) : (
                    demandRows.map((row) => (
                      <tr key={row.district}>
                        <td className="py-3.5 px-4 font-semibold text-navy-950">
                          {row.district}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.drinkingWaterLitres.toLocaleString('en-IN')} L
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.medicalKits}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.dryRationPacks}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.tarpaulins}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {row.rescueBoats}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-teal-700 tabular-nums">
                          {row.confidencePercent}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Module 5: Smart Resource Matching */}
        {activeModule === 'matching' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Smart Volunteer & Depot Matching
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Pairs open incidents with credentialed responders and stocked depots by skill,
                  language, and ETA.
                </p>
              </div>
              {user?.role !== 'citizen' && (
                <button
                  type="button"
                  onClick={handleFetchSmartMatches}
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {busy ? 'Matching...' : 'Generate Advisory Matches'}
                </button>
              )}
            </div>
            {user?.role === 'citizen' ? (
              <div className="p-6 border border-slate-200 rounded-xl text-xs text-slate-600 bg-slate-50">
                Smart volunteer dispatch matching is restricted to verified volunteers and district administrators.
              </div>
            ) : smartMatches.length === 0 ? (
              <div className="p-6 border border-slate-200 rounded-xl text-xs text-slate-500">
                {apiConfig.mode === 'live_flask'
                  ? 'Click Generate Advisory Matches to pair unassigned open incidents with available volunteer units in your database.'
                  : 'No open match suggestions available.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                {smartMatches.map((match) => (
                  <div
                    key={match.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-teal-700">
                          {match.matchScorePercent}% Fit
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>ETA {match.estimatedEtaMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span>{match.district}</span>
                      </div>
                      <h3 className="text-sm font-bold text-navy-950">{match.incidentTitle}</h3>
                      <p className="text-xs text-navy-800">
                        Responder: <strong>{match.suggestedVolunteerName}</strong> · Depot:{' '}
                        <strong>{match.suggestedHubName}</strong>
                      </p>
                      <p className="text-xs text-slate-600">{match.rationale}</p>
                    </div>

                    <div className="shrink-0">
                      {match.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Dispatched
                        </span>
                      ) : user?.role === 'admin' || apiConfig.mode === 'demo' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApproveMatch(match)}
                          className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          Approve Dispatch
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-slate-500">
                          Admin approval required
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Module 6: Kannada-English Assistant */}
        {activeModule === 'bilingual' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Kannada–English Emergency Assistant
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Translate citizen distress calls and responder advisories between ಕನ್ನಡ and English
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setSourceLang('kn')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    sourceLang === 'kn' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  ಕನ್ನಡ → English
                </button>
                <button
                  type="button"
                  onClick={() => setSourceLang('en')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    sourceLang === 'en' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  English → ಕನ್ನಡ
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Load sample distress phrase:</span>
              {Object.entries(KANNADA_PHRASE_BANK).map(([key, val]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBilingualInput(sourceLang === 'kn' ? val.kn : val.en)}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-navy-900 rounded font-medium capitalize"
                >
                  {key} Scenario
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                <textarea
                  rows={4}
                  value={bilingualInput}
                  onChange={(e) => setBilingualInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleTranslate}
                  disabled={busy || !bilingualInput.trim()}
                  className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
                >
                  {busy ? 'Translating...' : 'Translate & Assess Urgency'}
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
                {bilingualOutput ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-navy-900">
                        {bilingualOutput.targetLanguage === 'en'
                          ? 'English Triage Translation'
                          : 'ಕನ್ನಡ ಸಲಹೆ ಅನುವಾದ'}
                      </span>
                      <SeverityText severity={bilingualOutput.urgencyDetected} />
                    </div>
                    <p className="text-sm text-navy-950 leading-relaxed">
                      {bilingualOutput.translatedText}
                    </p>
                    {bilingualOutput.transliteration && (
                      <p className="text-xs text-slate-500 pt-2 border-t border-slate-200">
                        Transliteration: {bilingualOutput.transliteration}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Click Translate & Assess Urgency to convert field messages.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Module 7: Image-Based Report Assistance */}
        {activeModule === 'vision' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-navy-950">
                Image-Based Incident Report Assistance
              </h2>
              <p className="text-xs text-slate-600">
                Upload a field photograph or pick a sample scene to extract hazard tags, severity,
                and a pre-filled incident draft.
              </p>

              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <ResilientImage
                  src={selectedImageUrl}
                  alt="Field photograph selected for AI hazard analysis"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50">
                  Upload Field Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 5 * 1024 * 1024) {
                        setModuleError('Image exceeds 5 MB limit for AI photo analysis.');
                        return;
                      }
                      setModuleError(null);
                      setSelectedFile(f);
                      setSelectedImageUrl(URL.createObjectURL(f));
                    }}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setSelectedImageUrl(DEMO_IMAGES.roadblockIncident);
                  }}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Sample: Roadblock
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setSelectedImageUrl(DEMO_IMAGES.fieldFlood);
                  }}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Sample: Flood Relief
                </button>
                <button
                  type="button"
                  onClick={handleAnalyzeImage}
                  disabled={busy}
                  className="ml-auto px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                >
                  {busy ? 'Analyzing...' : 'Analyze Scene'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              {imageAnalysis ? (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <span className="font-semibold text-navy-950">
                      Detected Scene Assessment
                    </span>
                    <SeverityText severity={imageAnalysis.suggestedSeverity} />
                  </div>
                  <div>
                    <span className="text-slate-500 block">Detected Hazards</span>
                    <span className="font-medium text-navy-900 mt-0.5 block">
                      {imageAnalysis.detectedHazards.join(' · ')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Access & Mobility Impact</span>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {imageAnalysis.accessibilityImpact}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Pre-Filled Report Draft</span>
                    <p className="text-navy-950 mt-0.5 leading-relaxed">
                      {imageAnalysis.draftDescription}
                    </p>
                  </div>

                  {draftSavedNotice && (
                    <p className="text-teal-800 font-semibold">{draftSavedNotice}</p>
                  )}

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleSendDraftToIncidentForm}
                      className="px-4 py-2 font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                    >
                      Prefill Incident Report Form
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('incidents')}
                      className="font-semibold text-navy-900 hover:underline"
                    >
                      Open Registry →
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Click Analyze Scene to inspect detected hazards and generate a draft incident
                  report.
                </p>
              )}
            </div>
          </section>
        )}

        {/* Module 8: Conversational AI Interface */}
        {activeModule === 'chat' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[460px] sm:h-[520px]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bot className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-base font-bold text-navy-950">
                    Operational Copilot
                  </h2>
                  <p className="text-xs text-slate-500">
                    {apiConfig.mode === 'live_flask'
                      ? 'Advisory operational assistant · Coordinator approval required'
                      : 'Development Preview · Local demonstration telemetry'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setChatInput('Summarize Kodagu water deficit and priority dispatches')
                }
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                Sample Prompt
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`max-w-2xl rounded-xl p-4 text-sm ${
                    msg.sender === 'user'
                      ? 'ml-auto bg-navy-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="leading-relaxed">{msg.text}</p>
                  {msg.referencedIncidentIds && msg.referencedIncidentIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="text-xs text-slate-500">Referenced:</span>
                      {msg.referencedIncidentIds.map((refCode) => {
                        const matched = incidents.find((i) => i.referenceCode === refCode);
                        return matched ? (
                          <button
                            key={refCode}
                            type="button"
                            onClick={() => {
                              setSelectedIncidentId(matched.id);
                              navigate('incidents');
                            }}
                            className="text-xs font-mono font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded hover:bg-teal-100"
                          >
                            {refCode}
                          </button>
                        ) : (
                          <span key={refCode} className="text-xs font-mono text-teal-700">
                            {refCode}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
              {busy && activeModule === 'chat' && (
                <div className="max-w-xs rounded-xl p-3 text-xs bg-white border border-slate-200 text-slate-500">
                  Analyzing live database telemetry...
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-4 border-t border-slate-200 bg-white flex items-center gap-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about active incidents, depot stock deficits, or dispatch priorities..."
                className="flex-1 px-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="submit"
                disabled={busy || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                Send
              </button>
            </form>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
};
