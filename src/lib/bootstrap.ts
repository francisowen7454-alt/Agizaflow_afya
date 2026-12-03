import type {
  DeliverySettings,
  PackageItem,
  PaymentMethod,
  ProductInfo,
  TestimonialItem,
  WebsiteSettings,
} from '../types';

export interface InitialBootstrapData {
  website: WebsiteSettings | null;
  delivery: DeliverySettings | null;
  product: ProductInfo | null;
  products: ProductInfo[];
  packages: PackageItem[];
  paymentMethods: PaymentMethod[];
  testimonials: TestimonialItem[];
  adminStatus?: {
    needsSetup: boolean;
    envConfigured: boolean;
    hasAdmin: boolean;
  };
}

let cachedBootstrap: InitialBootstrapData | null | undefined;

export function getInitialBootstrap(): InitialBootstrapData | null {
  if (cachedBootstrap !== undefined) return cachedBootstrap;
  if (typeof document === 'undefined') {
    cachedBootstrap = null;
    return null;
  }
  try {
    const el = document.getElementById('agizaflow-bootstrap');
    if (!el || !el.textContent) {
      cachedBootstrap = null;
      return null;
    }
    cachedBootstrap = JSON.parse(el.textContent) as InitialBootstrapData;
    return cachedBootstrap;
  } catch {
    cachedBootstrap = null;
    return null;
  }
}

export function getStaticFallbackBootstrap(): InitialBootstrapData {
  const products: ProductInfo[] = [
    {
      id: 2,
      name: 'Virutubisho vya Asili kwa Changamoto ya Kisukari',
      description:
        'Mchanganyiko wa mimea asilia na virutubisho vilivyoandaliwa kusaidia mwili kudhibiti kiwango cha sukari kwenye damu, kuongeza nguvu na kupunguza uchovu wa kila siku.',
      ingredients: 'Viambato asilia vya kusaidia uwiano wa sukari.',
      manufacturer_details: 'AgizaFlow Botanicals',
      intended_use:
        'Kwa watu wenye changamoto ya sukari kupanda au kushuka wanaohitaji msaada wa lishe na virutubisho vya asili.',
      instructions:
        'Tumia kulingana na kipimo kilichoainishwa kwenye kifurushi chako. Pima sukari mara kwa mara na endelea kufuata ushauri wa daktari.',
      warnings:
        'Usizidishe kipimo kilichopendekezwa. Wasiliana na daktari wako kabla ya kubadilisha dawa unazotumia. Weka mbali na watoto.',
      regulatory_info: '',
    },
    {
      id: 3,
      name: 'Virutubisho vya Asili kwa Shinikizo la Damu (Pressure)',
      description:
        'Mchanganyiko wa virutubisho vya mimea asilia kusaidia mzunguko mzuri wa damu, kulainisha mishipa ya damu na kutuliza shinikizo la damu (pressure).',
      ingredients: 'Viambato asilia vya kusaidia afya ya moyo na mishipa ya damu.',
      manufacturer_details: 'AgizaFlow Botanicals',
      intended_use:
        'Kwa watu wenye changamoto ya shinikizo la damu (pressure ya kupanda au kutokaa sawa) wanaotaka kuimarisha afya ya moyo na mzunguko wa damu.',
      instructions:
        'Fuata maelekezo ya kipimo kwenye kifurushi chako kila siku. Punguza chumvi nyingi na fanya mazoezi mepesi.',
      warnings:
        'Usizidishe kipimo kilichopendekezwa. Endelea na ufuatiliaji wa vipimo vya pressure na ushauri wa mtaalamu wa afya. Weka mbali na watoto.',
      regulatory_info: '',
    },
  ];

  const packages: PackageItem[] = [
    {
      id: 1,
      product_id: 2,
      code: 'FULL',
      slug: 'full-package',
      name: 'FULL PACKAGE — KISUKARI',
      subtitle: 'Dozi Kamili ya Changamoto ya Kisukari',
      price_tzs: 489000,
      image_url: '/src/assets/images/package_full_set_1795548956814.jpg',
      details:
        'Kifurushi kamili cha virutubisho vya asili kilichokusudiwa kusawazisha kiwango cha sukari kwenye damu, kuongeza nguvu za mwili na kupunguza uchovu wa kisukari.',
      dosage_duration: 'Mzunguko kamili (Complete Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 1,
    },
    {
      id: 2,
      product_id: 2,
      code: 'NUSU',
      slug: 'nusu-package',
      name: 'NUSU PACKAGE — KISUKARI',
      subtitle: 'Kifurushi cha Kati — Kisukari',
      price_tzs: 244500,
      image_url: '/src/assets/images/package_nusu_set_1795548957352.jpg',
      details:
        'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia udhibiti wa sukari mwilini.',
      dosage_duration: 'Mzunguko wa kati (Half Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 2,
    },
    {
      id: 3,
      product_id: 2,
      code: 'ROBO',
      slug: 'robo-package',
      name: 'ROBO PACKAGE — KISUKARI',
      subtitle: 'Kifurushi cha Kuanzia — Kisukari',
      price_tzs: 122500,
      image_url: '/src/assets/images/package_robo_set_1795548959121.jpg',
      details:
        'Kifurushi cha awali kwa wateja wenye changamoto ya kisukari wanaopenda kuanza na dozi fupi ya majaribio.',
      dosage_duration: 'Mzunguko wa awali (Starter Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 3,
    },
    {
      id: 4,
      product_id: 3,
      code: 'PRESSURE_FULL',
      slug: 'pressure-full-package',
      name: 'FULL PACKAGE — PRESSURE',
      subtitle: 'Dozi Kamili ya Shinikizo la Damu (Pressure)',
      price_tzs: 360000,
      image_url: '/src/assets/images/pressure_kamili_set_1796205048877.jpg',
      details:
        'Kifurushi kamili cha virutubisho vya mimea asilia kusaidia kutuliza shinikizo la damu (pressure), kuboresha mzunguko wa damu na kuimarisha afya ya moyo.',
      dosage_duration: 'Mzunguko kamili (Complete Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 4,
    },
    {
      id: 5,
      product_id: 3,
      code: 'PRESSURE_NUSU',
      slug: 'pressure-nusu-package',
      name: 'NUSU PACKAGE — PRESSURE',
      subtitle: 'Kifurushi cha Kati — Shinikizo la Damu (Pressure)',
      price_tzs: 220000,
      image_url: '/src/assets/images/pressure_msingi_set_1796205050282.jpg',
      details:
        'Chaguo la kati linalofaa kwa kuanza au kuendeleza matumizi ya virutubisho vya asili kusaidia uwiano mzuri wa shinikizo la damu (pressure).',
      dosage_duration: 'Mzunguko wa kati (Half Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 5,
    },
    {
      id: 6,
      product_id: 3,
      code: 'PRESSURE_ROBO',
      slug: 'pressure-robo-package',
      name: 'ROBO PACKAGE — PRESSURE',
      subtitle: 'Kifurushi cha Kuanzia — Shinikizo la Damu (Pressure)',
      price_tzs: 125000,
      image_url: '/src/assets/images/pressure_robo_set_1796205252529.jpg',
      details:
        'Kifurushi cha kuanzia kwa wenye changamoto ya pressure ili kusaidia utulivu wa mishipa ya damu, usingizi tulivu na ustawi wa moyo kila siku.',
      dosage_duration: 'Mzunguko wa awali (Starter Program)',
      emergency_phone: '',
      active: 1,
      sort_order: 6,
    },
  ];

  return {
    website: {
      id: 1,
      business_name: 'AgizaFlow Botanicals',
      tagline: 'Suluhisho la Asili kwa Changamoto za Kisukari na Pressure',
      logo_url: '',
      hero_image_url: '/src/assets/images/hero_botanical_wellness_1795548957654.jpg',
      hero_headline: 'Ustawi Bora kwa Changamoto za Kisukari na Pressure',
      hero_subheadline:
        'Chagua kifurushi kinachokufaa kwa ajili ya changamoto za kisukari na shinikizo la damu (pressure). Tunatuma Tanzania nzima na nje ya nchi kwa usiri na uangalifu wa hali ya juu.',
      cta_label: 'NUNUA SASA',
      primary_color: '#14532D',
      accent_color: '#B45309',
      surface_color: '#FAF8F5',
      contact_phone: '',
      contact_email: '',
      business_location: 'Dar es Salaam, Tanzania',
      support_hours: 'Jumatatu – Jumapili: 08:00 – 20:00 EAT',
      meta_pixel_id: '',
      ga_measurement_id: '',
      privacy_notice:
        'Taarifa zako za mawasiliano na mahali pa kupelekewa mzigo zinatumika tu kukamilisha na kufikisha oda yako kwa usiri.',
      compliance_disclaimer:
        'Virutubisho vya asili vinavyosaidia ustawi wa mwili. Havichukui nafasi ya matibabu au ushauri wa daktari.',
    },
    delivery: {
      domestic_delivery_enabled: 1,
      international_delivery_enabled: 1,
      pickup_enabled: 1,
      pickup_hub_label: 'Kariakoo / Posta Pickup Desk (Dar es Salaam)',
      pickup_instructions:
        'Unaweza kuchukua mzigo wako mwenyewe au kutuma mtu baada ya malipo kuthibitishwa.',
      default_fee_note: 'Gharama za usafiri zitathibitishwa na msimamizi kulingana na eneo lako.',
    },
    product: products[0],
    products,
    packages,
    paymentMethods: [],
    testimonials: [],
  };
}
