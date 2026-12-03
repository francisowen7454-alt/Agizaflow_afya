import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Language = 'sw' | 'en';

interface LanguageContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  tr: (sw: string, en: string) => string;
  translateDynamic: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'sw',
  setLang: () => {},
  toggleLang: () => {},
  tr: (sw) => sw,
  translateDynamic: (text) => text,
});

const DYNAMIC_EN_MAP: Record<string, string> = {
  'NUNUA SASA': 'BUY NOW',
  'Suluhisho la Asili kwa Changamoto za Kisukari na Pressure':
    'Natural Wellness Solutions for Diabetes & Blood Pressure',
  'Ustawi Bora kwa Changamoto za Kisukari na Pressure':
    'Balanced Natural Support for Diabetes & Blood Pressure',
  'Chagua kifurushi kinachokufaa kwa ajili ya changamoto za kisukari na shinikizo la damu (pressure). Tunatuma Tanzania nzima na nje ya nchi kwa usiri na uangalifu wa hali ya juu.':
    'Choose the package that fits your needs for diabetes and blood pressure wellness. Discreet nationwide & international delivery.',
  'Mchanganyiko Maalum wa Kisukari na Pressure':
    'Special Diabetes & Blood Pressure Botanical Blend',
  'Virutubisho vya Asili kwa Changamoto ya Kisukari':
    'Natural Botanical Supplements for Diabetes Support',
  'Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)':
    'Natural Botanical Supplements for Blood Pressure Support',
  'Dozi Kamili ya Changamoto ya Kisukari': 'Complete Diabetes Support Dose',
  'Kifurushi cha Kati — Kisukari': 'Mid-Level Package — Diabetes',
  'Kifurushi cha Kuanzia — Kisukari': 'Starter Package — Diabetes',
  'Dozi Kamili ya Shinikizo la Damu (Pressure)': 'Complete Blood Pressure (Hypertension) Dose',
  'Kifurushi cha Kati — Shinikizo la Damu (Pressure)':
    'Mid-Level Package — Blood Pressure',
  'Kifurushi cha Kuanzia — Shinikizo la Damu (Pressure)':
    'Starter Package — Blood Pressure',
};

function getInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem('agizaflow_lang');
    if (saved === 'en' || saved === 'sw') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'sw';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(getInitialLanguage);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem('agizaflow_lang', next);
    } catch {
      // Ignore storage write restrictions
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const toggleLang = () => setLang(lang === 'sw' ? 'en' : 'sw');

  const tr = (sw: string, en: string) => (lang === 'en' ? en : sw);

  const translateDynamic = (text: string) => {
    if (!text || lang === 'sw') return text;
    const trimmed = text.trim();
    if (DYNAMIC_EN_MAP[trimmed]) return DYNAMIC_EN_MAP[trimmed];
    return text;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, tr, translateDynamic }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
