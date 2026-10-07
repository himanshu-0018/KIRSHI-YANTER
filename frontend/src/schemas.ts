// Dynamic form schemas per category type.
export type FieldType = "text" | "number" | "picker" | "bool";

export type Field = {
  key: string;
  label_en: string;
  label_hi: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  placeholder?: string;
};

export type Section = {
  title_en: string;
  title_hi: string;
  fields: Field[];
};

const COND = ["Excellent", "Good", "Average"];
const YES_NO = ["Yes", "No"];

export const TRACTOR_SCHEMA: Section[] = [
  {
    title_en: "Basic Details", title_hi: "बेसिक जानकारी",
    fields: [
      { key: "brand", label_en: "Brand", label_hi: "कंपनी", type: "picker", options: ["Mahindra", "Sonalika", "New Holland", "Swaraj", "John Deere", "Massey Ferguson", "Eicher", "Other"], required: true },
      { key: "model", label_en: "Model", label_hi: "मॉडल", type: "text", required: true },
      { key: "hp", label_en: "HP", label_hi: "कितने HP का", type: "number", required: true },
      { key: "mfg_year", label_en: "Manufacturing Year", label_hi: "बनने का साल", type: "number", required: true },
      { key: "purchase_year", label_en: "Purchase Year", label_hi: "खरीदने का साल", type: "number" },
      { key: "registration", label_en: "Registration Number", label_hi: "नंबर प्लेट (रजिस्ट्रेशन)", type: "text" },
      { key: "owners", label_en: "Number of Owners", label_hi: "कितने मालिक रहे", type: "picker", options: ["1st", "2nd", "3rd", "4th+"] },
      { key: "hours", label_en: "Hours / Meter Reading", label_hi: "घंटे / मीटर रीडिंग", type: "number" },
    ],
  },
  {
    title_en: "Condition", title_hi: "हालत",
    fields: [
      { key: "overall_condition", label_en: "Overall Condition", label_hi: "कुल मिलाकर हालत", type: "picker", options: COND, required: true },
      { key: "engine", label_en: "Engine Condition", label_hi: "इंजन की हालत", type: "picker", options: COND },
      { key: "tyres", label_en: "Tyre Condition", label_hi: "टायर की हालत", type: "picker", options: COND },
      { key: "hydraulic", label_en: "Hydraulic Condition", label_hi: "हाइड्रोलिक की हालत", type: "picker", options: COND },
      { key: "gearbox", label_en: "Gearbox Condition", label_hi: "गियरबॉक्स की हालत", type: "picker", options: COND },
      { key: "pto", label_en: "PTO Condition", label_hi: "PTO की हालत", type: "picker", options: COND },
      { key: "battery", label_en: "Battery Condition", label_hi: "बैटरी की हालत", type: "picker", options: COND },
      { key: "major_repair", label_en: "Any Major Repair?", label_hi: "कोई बड़ी रिपेयर हुई?", type: "picker", options: YES_NO },
      { key: "accident", label_en: "Accident History", label_hi: "कभी एक्सीडेंट हुआ?", type: "picker", options: YES_NO },
    ],
  },
  {
    title_en: "Documents", title_hi: "कागज़ात",
    fields: [
      { key: "rc", label_en: "RC Available", label_hi: "RC है?", type: "picker", options: YES_NO },
      { key: "insurance", label_en: "Insurance", label_hi: "इंश्योरेंस", type: "picker", options: ["Valid", "Expired", "None"] },
      { key: "loan_status", label_en: "Loan Status", label_hi: "लोन", type: "picker", options: ["Clear", "Loan Running"] },
    ],
  },
];

export const TROLLEY_SCHEMA: Section[] = [
  {
    title_en: "Basic Details", title_hi: "बेसिक जानकारी",
    fields: [
      { key: "trolley_type", label_en: "Trolley Type", label_hi: "ट्रॉली किस तरह की", type: "picker", options: ["Normal", "Hydraulic", "Tipping", "Other"], required: true },
      { key: "model", label_en: "Model", label_hi: "मॉडल", type: "text" },
      { key: "mfg_year", label_en: "Manufacturing Year", label_hi: "बनने का साल", type: "number", required: true },
      { key: "purchase_year", label_en: "Purchase Year", label_hi: "खरीदने का साल", type: "number" },
      { key: "capacity_ton", label_en: "Capacity (Ton)", label_hi: "कितने टन की", type: "number", required: true },
      { key: "length", label_en: "Length (ft)", label_hi: "लंबाई (फीट)", type: "number" },
      { key: "width", label_en: "Width (ft)", label_hi: "चौड़ाई (फीट)", type: "number" },
      { key: "height", label_en: "Height (ft)", label_hi: "ऊँचाई (फीट)", type: "number" },
    ],
  },
  {
    title_en: "Condition", title_hi: "हालत",
    fields: [
      { key: "overall_condition", label_en: "Overall Condition", label_hi: "कुल मिलाकर हालत", type: "picker", options: COND, required: true },
      { key: "tyres", label_en: "Tyre Condition", label_hi: "टायर की हालत", type: "picker", options: COND },
      { key: "hydraulic", label_en: "Hydraulic Condition", label_hi: "हाइड्रोलिक की हालत", type: "picker", options: COND },
      { key: "chassis", label_en: "Chassis Condition", label_hi: "चेसिस की हालत", type: "picker", options: COND },
      { key: "body", label_en: "Body/Floor Condition", label_hi: "बॉडी की हालत", type: "picker", options: COND },
      { key: "brakes", label_en: "Brakes", label_hi: "ब्रेक", type: "picker", options: YES_NO },
      { key: "major_repair", label_en: "Any Major Repair?", label_hi: "कोई बड़ी रिपेयर हुई?", type: "picker", options: YES_NO },
    ],
  },
  {
    title_en: "Features", title_hi: "खूबियाँ",
    fields: [
      { key: "hydraulic_f", label_en: "Hydraulic", label_hi: "हाइड्रोलिक", type: "picker", options: YES_NO },
      { key: "axle", label_en: "Axle", label_hi: "एक्सल", type: "picker", options: ["Single", "Double"] },
      { key: "side_opening", label_en: "Side Opening", label_hi: "साइड से खुलती है?", type: "picker", options: YES_NO },
      { key: "rear_opening", label_en: "Rear Opening", label_hi: "पीछे से खुलती है?", type: "picker", options: YES_NO },
      { key: "leaf_spring", label_en: "Leaf Spring", label_hi: "लीफ स्प्रिंग", type: "picker", options: YES_NO },
    ],
  },
];

export const ROTAVATOR_SCHEMA: Section[] = [
  {
    title_en: "Basic Details", title_hi: "बेसिक जानकारी",
    fields: [
      { key: "brand", label_en: "Brand / Company", label_hi: "कंपनी", type: "text", required: true },
      { key: "model", label_en: "Model", label_hi: "मॉडल", type: "text" },
      { key: "mfg_year", label_en: "Manufacturing Year", label_hi: "बनने का साल", type: "number", required: true },
      { key: "purchase_year", label_en: "Purchase Year", label_hi: "खरीदने का साल", type: "number" },
      { key: "working_width", label_en: "Working Width", label_hi: "काम की चौड़ाई", type: "picker", options: ["5 ft", "6 ft", "7 ft", "8 ft", "Other"] },
      { key: "blades", label_en: "Number of Blades", label_hi: "कितने ब्लेड", type: "number" },
      { key: "blade_type", label_en: "Blade Type", label_hi: "ब्लेड किस तरह का", type: "text" },
      { key: "hp_required", label_en: "Tractor HP Required", label_hi: "कितने HP का ट्रैक्टर चाहिए", type: "number" },
    ],
  },
  {
    title_en: "Condition", title_hi: "हालत",
    fields: [
      { key: "overall_condition", label_en: "Overall Condition", label_hi: "कुल मिलाकर हालत", type: "picker", options: COND, required: true },
      { key: "blades_cond", label_en: "Blades Condition", label_hi: "ब्लेड की हालत", type: "picker", options: ["New", "Good", "Need Replacement"] },
      { key: "gearbox", label_en: "Gearbox Condition", label_hi: "गियरबॉक्स की हालत", type: "picker", options: COND },
      { key: "side_gear", label_en: "Side Gear Condition", label_hi: "साइड गियर की हालत", type: "picker", options: COND },
      { key: "bearing", label_en: "Bearing Condition", label_hi: "बेयरिंग की हालत", type: "picker", options: COND },
      { key: "pto_shaft", label_en: "PTO Shaft Condition", label_hi: "PTO शाफ्ट की हालत", type: "picker", options: COND },
      { key: "oil_leak", label_en: "Oil Leakage", label_hi: "तेल लीक होता है?", type: "picker", options: YES_NO },
      { key: "major_repair", label_en: "Any Major Repair", label_hi: "कोई बड़ी रिपेयर हुई?", type: "picker", options: YES_NO },
    ],
  },
  {
    title_en: "Usage", title_hi: "इस्तेमाल",
    fields: [
      { key: "hours_used", label_en: "Approx. Hours Used", label_hi: "करीब कितने घंटे चला", type: "number" },
      { key: "acres", label_en: "Approx. Acres Worked", label_hi: "करीब कितने एकड़ में चला", type: "number" },
      { key: "used_on", label_en: "Used on", label_hi: "किस फ़सल में चलाया", type: "picker", options: ["Wheat", "Paddy", "Cotton", "Other"] },
    ],
  },
  {
    title_en: "Documents", title_hi: "कागज़ात",
    fields: [
      { key: "bill", label_en: "Purchase Bill", label_hi: "खरीद का बिल", type: "picker", options: ["Available", "Not Available"] },
      { key: "warranty", label_en: "Warranty", label_hi: "वारंटी", type: "picker", options: YES_NO },
    ],
  },
];

export const GENERIC_SCHEMA: Section[] = [
  {
    title_en: "Basic Details", title_hi: "बेसिक जानकारी",
    fields: [
      { key: "brand", label_en: "Brand / Company", label_hi: "कंपनी", type: "text", required: true },
      { key: "model", label_en: "Model", label_hi: "मॉडल", type: "text" },
      { key: "mfg_year", label_en: "Manufacturing Year", label_hi: "बनने का साल", type: "number", required: true },
      { key: "purchase_year", label_en: "Purchase Year", label_hi: "खरीदने का साल", type: "number" },
      { key: "working_width", label_en: "Working Width", label_hi: "काम की चौड़ाई", type: "text" },
      { key: "tines", label_en: "Number of Tines/Tyne", label_hi: "कितने टाइन", type: "number" },
      { key: "tine_type", label_en: "Tine Type", label_hi: "टाइन किस तरह का", type: "picker", options: ["Rigid", "Spring Loaded"] },
      { key: "hp_required", label_en: "Tractor HP Required", label_hi: "कितने HP का ट्रैक्टर चाहिए", type: "number" },
    ],
  },
  {
    title_en: "Condition", title_hi: "हालत",
    fields: [
      { key: "overall_condition", label_en: "Overall Condition", label_hi: "कुल मिलाकर हालत", type: "picker", options: COND, required: true },
      { key: "tines_cond", label_en: "Tines Condition", label_hi: "टाइन की हालत", type: "picker", options: COND },
      { key: "tines_wear", label_en: "Tines Wear", label_hi: "टाइन कितने घिसे", type: "picker", options: ["New", "Medium", "Worn"] },
      { key: "frame", label_en: "Frame Condition", label_hi: "फ़्रेम की हालत", type: "picker", options: COND },
      { key: "shovel", label_en: "Shovel Condition", label_hi: "शॉवेल की हालत", type: "picker", options: COND },
      { key: "hitch", label_en: "Hitch Condition", label_hi: "हिच की हालत", type: "picker", options: COND },
      { key: "weld_repair", label_en: "Any Welding/Repair", label_hi: "कोई वेल्डिंग/रिपेयर हुई?", type: "picker", options: YES_NO },
      { key: "major_damage", label_en: "Any Major Damage", label_hi: "कोई बड़ा नुकसान?", type: "picker", options: YES_NO },
    ],
  },
  {
    title_en: "Usage", title_hi: "इस्तेमाल",
    fields: [
      { key: "acres", label_en: "Approx. Acres Worked", label_hi: "करीब कितने एकड़ में चला", type: "number" },
      { key: "used_for", label_en: "Used for", label_hi: "किस काम में चलाया", type: "picker", options: ["Wheat", "Paddy", "Cotton", "Other"] },
      { key: "usage_level", label_en: "Approx. Usage", label_hi: "कितना इस्तेमाल हुआ", type: "picker", options: ["Low", "Medium", "Heavy"] },
    ],
  },
  {
    title_en: "Documents", title_hi: "कागज़ात",
    fields: [
      { key: "bill", label_en: "Purchase Bill", label_hi: "खरीद का बिल", type: "picker", options: ["Available", "Not Available"] },
      { key: "warranty", label_en: "Warranty", label_hi: "वारंटी", type: "picker", options: YES_NO },
    ],
  },
];

// ---- Field helpers for the newer category forms ----
const txt = (key: string, en: string, hi: string, required = false): Field => ({ key, label_en: en, label_hi: hi, type: "text", required });
const num = (key: string, en: string, hi: string): Field => ({ key, label_en: en, label_hi: hi, type: "number" });
const pick = (key: string, en: string, hi: string, options: string[]): Field => ({ key, label_en: en, label_hi: hi, type: "picker", options });

const GOOD_ABN = ["Good", "Abnormal"];
const HP_RANGES = ["15-25", "26-35", "36-45", "46-55", "56-65"];
const OWNERS = ["1st", "2nd", "3rd"];
const NEW_USED = ["New", "Used"];

const BRAND = txt("brand", "Brand", "कंपनी का नाम", true);
const MODEL = txt("model", "Model", "मॉडल", true);
const OWNER = pick("owners", "Owner", "मालिक", OWNERS);
const CONDITION_NU = pick("condition", "Condition", "स्थिति", NEW_USED);
const OVERALL = pick("overall_condition", "Overall Condition", "कुल स्थिति", COND);
const WELD = pick("weld_repair", "Welding/Repair", "वेल्डिंग या मरम्मत", YES_NO);
const ANY_PROBLEM = pick("any_problem", "Any Problem", "कोई खराबी", YES_NO);
const ANY_REPAIR = pick("any_repair", "Any Repair", "कोई मरम्मत", YES_NO);
const HP_REQ = pick("hp_range", "Tractor HP Required", "आवश्यक ट्रैक्टर HP", HP_RANGES);

const basic = (fields: Field[]): Section => ({ title_en: "Basic Details", title_hi: "बेसिक जानकारी", fields });
const specs = (fields: Field[]): Section => ({ title_en: "Specifications", title_hi: "विशेषताएं", fields });
const features = (fields: Field[]): Section => ({ title_en: "Features", title_hi: "सुविधाएं", fields });
const condition = (fields: Field[]): Section => ({ title_en: "Condition", title_hi: "स्थिति", fields });

export const DISC_HARROW_SCHEMA: Section[] = [
  basic([BRAND, MODEL]),
  specs([
    pick("num_discs", "Number of Discs", "डिस्क की संख्या", ["16", "18", "20", "22", "24", "28", "Other"]),
    num("disc_size", "Disc Size (inch)", "डिस्क का आकार (इंच)"),
    num("disc_thickness", "Disc Thickness (mm)", "डिस्क की मोटाई (mm)"),
    num("working_width_ft", "Working Width (feet)", "कार्य चौड़ाई (फीट)"),
    num("working_depth", "Working Depth (inch)", "कार्य गहराई (इंच)"),
    num("hp_required", "Tractor HP Required", "आवश्यक ट्रैक्टर HP"),
    num("weight", "Weight (kg)", "वजन (kg)"),
  ]),
  condition([
    OVERALL,
    pick("disc_condition", "Disc Condition", "डिस्क की स्थिति", ["New", "Good", "Replace Required"]),
    pick("bearing_gr", "Bearing Condition", "बेयरिंग की स्थिति", ["Good", "Replace Required"]),
    pick("frame_gd", "Frame Condition", "फ्रेम की स्थिति", ["Good", "Damaged"]),
    WELD,
  ]),
];

export const THRESHER_SCHEMA: Section[] = [
  basic([BRAND, MODEL, OWNER]),
  specs([
    pick("thresher_type", "Thresher Type", "थ्रेशर का प्रकार", ["Wheat", "Multi-Crop", "Other"]),
    num("blades", "Number of Blades", "ब्लेड की संख्या"),
    txt("fan_type", "Fan Type", "पंखे का प्रकार"),
    pick("feeding_type", "Feeding Type", "फीडिंग प्रकार", ["Manual", "Automatic"]),
    HP_REQ,
    pick("cleaning_quality", "Cleaning Quality", "सफाई की गुणवत्ता", COND),
    num("output_capacity", "Output Capacity (Quintal/Hour)", "आउटपुट क्षमता (क्विंटल/घंटा)"),
  ]),
  condition([
    OVERALL,
    pick("drum_condition", "Drum Condition", "ड्रम की स्थिति", COND),
    pick("bearing", "Bearing Condition", "बेयरिंग की स्थिति", COND),
    pick("belt_condition", "Belt Condition", "बेल्ट की स्थिति", COND),
    pick("fan_condition", "Fan Condition", "पंखे की स्थिति", COND),
    pick("frame", "Frame Condition", "फ्रेम की स्थिति", COND),
    WELD,
    ANY_PROBLEM,
  ]),
];

export const SEED_DRILL_SCHEMA: Section[] = [
  basic([BRAND, MODEL, OWNER]),
  specs([
    num("tines", "Number of Tynes", "कुल फालों की संख्या"),
    num("seed_openers", "Number of Seed Openers", "सीड ओपनर की संख्या"),
    num("working_width_ft", "Working Width (feet)", "कार्य चौड़ाई (फीट)"),
    num("row_spacing", "Row Spacing (inch)", "कतार दूरी (इंच)"),
    num("seed_tank", "Seed Tank Capacity (kg)", "बीज टैंक क्षमता (kg)"),
    num("fertilizer_tank", "Fertilizer Tank Capacity (kg)", "खाद टैंक क्षमता (kg)"),
    HP_REQ,
  ]),
  features([
    pick("suitable_crops", "Suitable Crops", "उपयुक्त फसलें", ["Wheat", "Mustard", "Gram", "Other"]),
    pick("seed_rate_adj", "Seed Rate Adjustment", "बीज दर समायोजन", YES_NO),
    pick("fertilizer_app", "Fertilizer Application", "खाद डालने की सुविधा", YES_NO),
  ]),
  condition([
    OVERALL,
    pick("seed_meter", "Seed Meter Condition", "सीड मीटर की स्थिति", COND),
    pick("fertilizer_meter", "Fertilizer Meter Condition", "खाद मीटर की स्थिति", COND),
    pick("tines_cond", "Tyne Condition", "फालों की स्थिति", COND),
    pick("bearing", "Bearing Condition", "बेयरिंग की स्थिति", COND),
    pick("frame", "Frame Condition", "फ्रेम की स्थिति", COND),
    WELD,
    ANY_PROBLEM,
  ]),
];

export const GODI_SCHEMA: Section[] = [
  basic([BRAND, MODEL, OWNER]),
  specs([
    pick("godi_type", "Type", "प्रकार", ["Manual", "Tractor Mounted"]),
    num("working_width_ft", "Working Width (feet)", "कार्य चौड़ाई (फीट)"),
    num("working_depth", "Working Depth (inch)", "कार्य गहराई (इंच)"),
    HP_REQ,
    num("weight", "Weight (kg)", "वजन (kg)"),
    pick("adjustable_width", "Adjustable Width", "चौड़ाई एडजस्ट करने की सुविधा", YES_NO),
  ]),
  condition([
    OVERALL,
    pick("blade_condition", "Blade Condition", "ब्लेड की स्थिति", COND),
    pick("frame", "Frame Condition", "फ्रेम की स्थिति", COND),
    WELD,
  ]),
];

export const LASER_LEVELER_SCHEMA: Section[] = [
  basic([BRAND, MODEL, OWNER]),
  specs([
    num("working_width_ft", "Working Width (feet)", "कार्य चौड़ाई (फीट)"),
    num("blade_size", "Bucket/Blade Size (feet)", "ब्लेड का आकार (फीट)"),
    HP_REQ,
    txt("hydraulic_req", "Hydraulic Requirement", "हाइड्रोलिक आवश्यकता"),
    pick("laser_receiver", "Laser Receiver", "लेज़र रिसीवर", YES_NO),
    pick("control_panel", "Control Panel", "कंट्रोल पैनल", YES_NO),
  ]),
  {
    title_en: "Laser System", title_hi: "लेज़र सिस्टम",
    fields: [
      pick("laser_transmitter", "Laser Transmitter", "लेज़र ट्रांसमीटर", ["Available", "Not Available"]),
      pick("laser_receiver_avail", "Laser Receiver Availability", "लेज़र रिसीवर उपलब्धता", ["Available", "Not Available"]),
      pick("auto_leveling", "Automatic Leveling", "ऑटोमैटिक लेवलिंग", YES_NO),
      num("working_range", "Working Range (meter)", "कार्य सीमा (मीटर)"),
      num("accuracy", "Accuracy (mm)", "सटीकता (mm)"),
      pick("remote_control", "Remote Control", "रिमोट कंट्रोल", YES_NO),
    ],
  },
  condition([
    OVERALL,
    pick("hydraulic", "Hydraulic Condition", "हाइड्रोलिक की स्थिति", COND),
    pick("blade_condition", "Blade Condition", "ब्लेड की स्थिति", COND),
    pick("laser_system_cond", "Laser System Condition", "लेज़र सिस्टम की स्थिति", COND),
    pick("receiver_cond", "Receiver Condition", "रिसीवर की स्थिति", COND),
    pick("control_panel_cond", "Control Panel Condition", "कंट्रोल पैनल की स्थिति", COND),
    pick("frame", "Frame Condition", "फ्रेम की स्थिति", COND),
    WELD,
    ANY_PROBLEM,
  ]),
];

export const ENGINE_SCHEMA: Section[] = [
  basic([BRAND, MODEL, CONDITION_NU]),
  specs([
    pick("engine_type", "Engine Type", "इंजन का प्रकार", ["Diesel", "Petrol"]),
    num("engine_hp", "Engine Power (HP)", "इंजन पावर (HP)"),
    num("cylinders", "Number of Cylinders", "सिलेंडर की संख्या"),
    pick("cooling", "Cooling System", "कूलिंग सिस्टम", ["Water", "Air"]),
    num("rated_rpm", "Rated RPM", "रेटेड RPM"),
    num("displacement", "Displacement (CC)", "इंजन क्षमता (CC)"),
    pick("starting_system", "Starting System", "स्टार्टिंग सिस्टम", ["Electric", "Manual"]),
    num("fuel_tank", "Fuel Tank Capacity (Litre)", "ईंधन टैंक क्षमता (लीटर)"),
  ]),
  condition([
    num("fuel_consumption", "Fuel Consumption (Litre/Hour)", "ईंधन खपत (लीटर/घंटा)"),
    num("hours_used", "Hours Used", "कुल चलने के घंटे"),
    OVERALL,
    pick("engine_starting", "Engine Starting", "स्टार्ट होने की स्थिति", GOOD_ABN),
    pick("smoke", "Smoke", "धुआं", ["No Smoke", "Light", "Heavy"]),
    pick("oil_leak", "Oil Leakage", "तेल रिसाव", YES_NO),
    pick("engine_sound", "Engine Sound", "इंजन की आवाज", GOOD_ABN),
    pick("battery_ga", "Battery Condition", "बैटरी की स्थिति", GOOD_ABN),
    pick("radiator", "Radiator Condition", "रेडिएटर की स्थिति", GOOD_ABN),
    ANY_REPAIR,
  ]),
];

export const SPRAYER_SCHEMA: Section[] = [
  basic([BRAND, MODEL, CONDITION_NU]),
  specs([
    num("tank_capacity", "Tank Capacity (Litre)", "टैंक क्षमता (लीटर)"),
    num("nozzles", "Number of Nozzles", "नोजल की संख्या"),
    num("spray_width", "Spray Width (feet)", "स्प्रे चौड़ाई (फीट)"),
    txt("pump_type", "Pump Type", "पंप का प्रकार"),
    num("pump_capacity", "Pump Capacity (L/min)", "पंप क्षमता (L/min)"),
    num("pressure", "Pressure (PSI)", "दबाव (PSI)"),
    pick("hp_range", "Tractor HP Required", "आवश्यक ट्रैक्टर HP", ["15-25", "26-35", "36-45", "46-55"]),
  ]),
  features([
    pick("adjustable_pressure", "Adjustable Pressure", "दबाव एडजस्टमेंट", YES_NO),
    pick("boom_foldable", "Boom Foldable", "बूम फोल्डिंग", YES_NO),
  ]),
  condition([
    OVERALL,
    pick("pump_condition", "Pump Condition", "पंप की स्थिति", GOOD_ABN),
    pick("nozzle_condition", "Nozzle Condition", "नोजल की स्थिति", GOOD_ABN),
    pick("tank_condition", "Tank Condition", "टैंक की स्थिति", GOOD_ABN),
    pick("pipe_condition", "Pipe/Hose Condition", "पाइप की स्थिति", GOOD_ABN),
    pick("leakage", "Leakage", "लीकेज", YES_NO),
    ANY_REPAIR,
  ]),
];

export const SUBMERSIBLE_SCHEMA: Section[] = [
  basic([BRAND, MODEL, CONDITION_NU]),
  specs([
    pick("motor_type_sub", "Motor Type", "मोटर का प्रकार", ["Submersible"]),
    num("power_hp", "Power (HP)", "पावर (HP)"),
    pick("phase", "Phase", "फेज", ["Single Phase", "Three Phase"]),
    num("voltage", "Voltage (V)", "वोल्टेज (V)"),
    num("rpm", "RPM", "आरपीएम"),
    num("bore_size", "Bore Size (inch)", "बोर साइज (इंच)"),
    num("motor_size", "Motor Size (inch)", "मोटर साइज (इंच)"),
    txt("head", "Head (Feet / Meter)", "हेड (फीट / मीटर)"),
    num("discharge", "Discharge (LPM)", "पानी की क्षमता (LPM)"),
    txt("pump_type", "Pump Type", "पंप का प्रकार"),
    txt("suitable_bore", "Suitable Bore Size", "उपयुक्त बोर साइज"),
    txt("water_discharge", "Water Discharge", "पानी का डिस्चार्ज"),
    txt("delivery_pipe", "Delivery Pipe Size", "डिलीवरी पाइप साइज"),
    pick("suitable_for", "Suitable For", "उपयोग", ["Agriculture", "Domestic", "Other"]),
  ]),
  condition([
    OVERALL,
    pick("motor_winding", "Motor Winding", "मोटर वाइंडिंग की स्थिति", GOOD_ABN),
    pick("pump_condition", "Pump Condition", "पंप की स्थिति", GOOD_ABN),
    pick("cable_condition", "Cable Condition", "केबल की स्थिति", GOOD_ABN),
    pick("starter_panel", "Starter/Panel Condition", "स्टार्टर/पैनल की स्थिति", GOOD_ABN),
    pick("bearing_ga", "Bearing Condition", "बेयरिंग की स्थिति", GOOD_ABN),
    ANY_REPAIR,
  ]),
];

export const SIMPLE_MOTOR_SCHEMA: Section[] = [
  basic([BRAND, MODEL, CONDITION_NU]),
  specs([
    txt("motor_type", "Motor Type", "मोटर का प्रकार"),
    num("power_hp", "Power (HP)", "पावर (HP)"),
    pick("phase", "Phase", "फेज", ["Single Phase", "Three Phase"]),
    num("voltage", "Voltage (V)", "वोल्टेज (V)"),
    num("rpm", "RPM", "आरपीएम"),
    num("current_amp", "Current (Amp)", "करंट (Amp)"),
    txt("motor_speed", "Motor Speed", "मोटर स्पीड"),
  ]),
  condition([
    OVERALL,
    pick("winding_condition", "Winding Condition", "वाइंडिंग की स्थिति", GOOD_ABN),
    pick("bearing_ga", "Bearing Condition", "बेयरिंग की स्थिति", GOOD_ABN),
    pick("body_condition", "Body Condition", "बॉडी की स्थिति", GOOD_ABN),
    ANY_REPAIR,
  ]),
];

export const COMBINE_SCHEMA: Section[] = [
  basic([BRAND, MODEL, OWNER]),
  specs([
    pick("self_propelled", "Self Propelled", "सेल्फ प्रोपेल्ड", YES_NO),
    pick("tractor_mounted", "Tractor Mounted", "ट्रैक्टर माउंटेड", YES_NO),
    num("engine_hp", "Engine Power (HP)", "इंजन पावर (HP)"),
    num("engine_hours", "Engine Hours", "इंजन के घंटे"),
    num("header_width", "Header Width (feet)", "हेडर चौड़ाई (फीट)"),
    num("cutting_width", "Cutting Width (feet)", "कटिंग चौड़ाई (फीट)"),
    num("grain_tank", "Grain Tank Capacity (Quintal)", "अनाज टैंक क्षमता (क्विंटल)"),
    num("threshing_capacity", "Threshing Capacity (Quintal/Hour)", "थ्रेशिंग क्षमता (क्विंटल/घंटा)"),
    num("cylinders", "Number of Cylinders", "सिलेंडर की संख्या"),
  ]),
  {
    title_en: "Suitable Crops", title_hi: "उपयुक्त फसलें",
    fields: [
      pick("crop_wheat", "Wheat", "गेहूं", YES_NO),
      pick("crop_paddy", "Paddy", "धान", YES_NO),
      pick("crop_maize", "Maize", "मक्का", YES_NO),
      pick("crop_other", "Other Crops", "अन्य फसलें", YES_NO),
    ],
  },
  condition([
    OVERALL,
    pick("engine_ga", "Engine Condition", "इंजन की स्थिति", GOOD_ABN),
    pick("header_condition", "Header Condition", "हेडर की स्थिति", GOOD_ABN),
    pick("thresher_condition", "Thresher Condition", "थ्रेशर की स्थिति", GOOD_ABN),
    pick("tyre_ga", "Tyre Condition", "टायर की स्थिति", GOOD_ABN),
    pick("hydraulic_ga", "Hydraulic Condition", "हाइड्रोलिक की स्थिति", GOOD_ABN),
    pick("belt_bearing", "Belt & Bearing Condition", "बेल्ट और बेयरिंग की स्थिति", GOOD_ABN),
    ANY_REPAIR,
  ]),
];

const SCHEMAS: Record<string, Section[]> = {
  tractor: TRACTOR_SCHEMA,
  trolley: TROLLEY_SCHEMA,
  rotavator: ROTAVATOR_SCHEMA,
  generic: GENERIC_SCHEMA,
  disc_harrow: DISC_HARROW_SCHEMA,
  thresher: THRESHER_SCHEMA,
  seed_drill: SEED_DRILL_SCHEMA,
  godi: GODI_SCHEMA,
  laser_leveler: LASER_LEVELER_SCHEMA,
  engine: ENGINE_SCHEMA,
  sprayer: SPRAYER_SCHEMA,
  submersible_motor: SUBMERSIBLE_SCHEMA,
  simple_motor: SIMPLE_MOTOR_SCHEMA,
  combine_harvester: COMBINE_SCHEMA,
};

// Newer form types offered in the admin "create category" picker.
export const EXTRA_SCHEMA_TYPES: { value: string; label: string }[] = [
  { value: "disc_harrow", label: "Disc Harrow" },
  { value: "thresher", label: "Thresher" },
  { value: "seed_drill", label: "Seed Drill" },
  { value: "godi", label: "Godi" },
  { value: "laser_leveler", label: "Laser Land Leveler" },
  { value: "engine", label: "Engine" },
  { value: "sprayer", label: "Sprayer" },
  { value: "submersible_motor", label: "Submersible Motor" },
  { value: "simple_motor", label: "Simple Motor" },
  { value: "combine_harvester", label: "Combine Harvester" },
];

export function getSchema(schemaType: string): Section[] {
  return SCHEMAS[schemaType] || GENERIC_SCHEMA;
}

// ---- Detail label & value translation (for listing detail page) ----
const ALL_SCHEMAS: Section[][] = Object.values(SCHEMAS);

const FIELD_LABELS: Record<string, { en: string; hi: string }> = {};
for (const sch of ALL_SCHEMAS) {
  for (const sec of sch) {
    for (const f of sec.fields) {
      if (!FIELD_LABELS[f.key]) FIELD_LABELS[f.key] = { en: f.label_en, hi: f.label_hi };
    }
  }
}

// Easy / everyday Hindi for the fixed dropdown option values used across schemas.
const VALUE_HI: Record<string, string> = {
  Excellent: "बढ़िया", Good: "अच्छा", Average: "ठीक-ठाक",
  Yes: "हाँ", No: "नहीं",
  New: "नया", "Need Replacement": "बदलना पड़ेगा",
  Medium: "ठीक-ठाक", Worn: "घिसा हुआ", Low: "कम", Heavy: "ज़्यादा",
  Valid: "चालू है", Expired: "खत्म हो गया", None: "नहीं है",
  Clear: "कोई लोन नहीं", "Loan Running": "लोन चल रहा है",
  Available: "है", "Not Available": "नहीं है",
  Rigid: "सख्त", "Spring Loaded": "स्प्रिंग वाला",
  Single: "सिंगल", Double: "डबल",
  Normal: "साधारण", Hydraulic: "हाइड्रोलिक", Tipping: "टिपिंग", Other: "अन्य",
  Wheat: "गेहूँ", Paddy: "धान", Cotton: "कपास",
  "1st": "पहला", "2nd": "दूसरा", "3rd": "तीसरा", "4th+": "चौथा+",
  "5 ft": "5 फीट", "6 ft": "6 फीट", "7 ft": "7 फीट", "8 ft": "8 फीट",
  // Tractor brands
  Mahindra: "महिंद्रा", Sonalika: "सोनालिका", "New Holland": "न्यू हॉलैंड",
  Swaraj: "स्वराज", "John Deere": "जॉन डियर", "Massey Ferguson": "मैसी फर्ग्यूसन",
  Eicher: "आयशर",
  // Newer category forms
  Used: "पुराना", Abnormal: "असामान्य", Damaged: "क्षतिग्रस्त", "Replace Required": "बदलने की जरूरत",
  Manual: "मैनुअल", Automatic: "ऑटोमैटिक", "Multi-Crop": "मल्टी-क्रॉप",
  Mustard: "सरसों", Gram: "चना", "Tractor Mounted": "ट्रैक्टर माउंटेड",
  Diesel: "डीजल", Petrol: "पेट्रोल", Water: "पानी", Air: "एयर", Electric: "इलेक्ट्रिक",
  "No Smoke": "धुआं नहीं", Light: "हल्का",
  Submersible: "सबमर्सिबल", "Single Phase": "सिंगल फेज", "Three Phase": "थ्री फेज",
  Agriculture: "कृषि", Domestic: "घरेलू",
};

export function detailLabel(key: string, lang: "en" | "hi"): string {
  const m = FIELD_LABELS[key];
  if (m) return lang === "hi" ? m.hi : m.en;
  return key.replace(/_/g, " ");
}

export function detailValue(val: any, lang: "en" | "hi"): string {
  const s = String(val);
  if (lang === "hi" && VALUE_HI[s]) return VALUE_HI[s];
  return s;
}

// Translate a dropdown option value for display (stored value stays English).
export function optionLabel(val: string, lang: "en" | "hi"): string {
  if (lang === "hi" && VALUE_HI[val]) return VALUE_HI[val];
  return val;
}
