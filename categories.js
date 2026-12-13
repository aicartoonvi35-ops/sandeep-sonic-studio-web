/**
 * Sandeep Sonic Studio — Intelligent Devotional Category Engine
 * Organizes real @SandeepSonicStudio YouTube videos using title, description,
 * tags, duration, Shorts metadata, and official YouTube playlist memberships.
 */

window.SSS_CATEGORIES = [
  {
    id: "all",
    name: "All Videos",
    hindi: "सभी वीडियो",
    icon: "all",
    accent: "#f6c453",
    description: "Every real upload from @SandeepSonicStudio",
    type: "special"
  },
  {
    id: "latest",
    name: "Latest Uploads",
    hindi: "नए अपलोड",
    icon: "sparkles",
    accent: "#ff8c1a",
    description: "Most recently published devotional tracks",
    type: "special"
  },
  {
    id: "bhakti_geet",
    name: "Bhakti Geet",
    hindi: "भक्ति गीत",
    icon: "music",
    accent: "#f6c453",
    description: "Soulful devotional songs & melodious Bhakti Geet",
    keys: ["भक्ति गीत", "भक्तिगीत", "भक्तिमय", "भक्ति", "bhakti geet", "bhakti song", "devotional song", "geet", "गीत"],
    playlistKeys: ["bhakti", "geet", "navratri", "vivah", "lokgeet"]
  },
  {
    id: "bhajan",
    name: "Bhajan",
    hindi: "भजन",
    icon: "lotus",
    accent: "#ff9d2e",
    description: "Traditional & modern devotional Bhajans",
    keys: ["भजन", "bhajan", "bhajans", "लोकभजन", "भक्ति भजन"],
    playlistKeys: ["bhajan", "bholenath", "krishna", "ram", "bajrangbali", "ganpati", "khatu"]
  },
  {
    id: "aarti",
    name: "Aarti",
    hindi: "आरती",
    icon: "diya",
    accent: "#ffad33",
    description: "Sacred Aarti chants & evening prayers",
    keys: ["आरती", "aarti", "arti", "vandana", "वंदना"],
    playlistKeys: ["aarti", "arti"]
  },
  {
    id: "chalisa",
    name: "Chalisa",
    hindi: "चालीसा",
    icon: "scroll",
    accent: "#f0b44c",
    description: "Sacred Chalisa recitations & stotra",
    keys: ["चालीसा", "chalisa", "चलिसा", "स्तोत्र", "stotra", "ashtak", "अष्टक"],
    playlistKeys: ["chalisa", "stotra"]
  },
  {
    id: "mantra",
    name: "Mantra",
    hindi: "मंत्र",
    icon: "om",
    accent: "#c084fc",
    description: "Sacred Mantras, chants & spiritual gyan",
    keys: ["मंत्र", "mantra", "jap", "जाप", "श्लोक", "shlok", "stuti", "स्तुति", "ज्ञानगाथा"],
    playlistKeys: ["mantra", "navgrah", "panchtatv"]
  },
  {
    id: "kirtan",
    name: "Kirtan",
    hindi: "कीर्तन",
    icon: "tabla",
    accent: "#38bdf8",
    description: "Jagran, satsang & devotional Kirtan",
    keys: ["कीर्तन", "kirtan", "सत्संग", "satsang", "जागरण", "jagran", "नाम संकीर्तन", "sankirtan"],
    playlistKeys: ["kirtan", "satsang", "jagran"]
  },
  {
    id: "mata_rani",
    name: "Mata Rani Bhajans",
    hindi: "माता रानी भजन",
    icon: "trishul",
    accent: "#f43f5e",
    description: "Maa Durga, Sherawali, Vaishno, Kali, Parvati & Devasar Mata",
    keys: ["माता", "माँ", "दुर्गा", "शेरावाली", "वैष्णो", "काली", "पर्वती", "गौरा", "नवरात्रि", "देवसर", "ललिता", "छिन्नमस्ता", "धूमावती", "ज्वाला", "कैला", "संतोषी", "मनसा", "varaahi", "varahi", "mata", "maa", "durga", "sherawali", "vaishno", "kali", "parvati", "navratri", "devasar", "kaila", "jwala", "lalita", "chhinnamasta", "dhumavati", "santoshi", "mansa", "devi"],
    playlistKeys: ["mata", "parvati", "sherawali", "vaishno", "kali", "navratri", "devasar", "kaila", "jwala", "santoshi", "bhairavi", "भैरवी"]
  },
  {
    id: "shiv",
    name: "Shiv Bhajans",
    hindi: "शिव भजन",
    icon: "damaru",
    accent: "#60a5fa",
    description: "Har Har Mahadev, Bholenath, Mahakal & Shiv-Gauri",
    keys: ["शिव", "महादेव", "भोले", "भोलेनाथ", "शंकर", "महाकाल", "डमरू", "वीरभद्र", "शरभ", "shiv", "mahadev", "bholenath", "bhole", "shankar", "mahakal", "gaura", "damaru"],
    playlistKeys: ["bholenath", "shiv", "mahadev"]
  },
  {
    id: "krishna",
    name: "Krishna Bhajans",
    hindi: "कृष्ण भजन",
    icon: "flute",
    accent: "#38bdf8",
    description: "Shri Krishna, Radha Rani, Kanha & Govind",
    keys: ["कृष्ण", "कन्हैया", "कान्हा", "राधा", "गोविंद", "मुरली", "बाँसुरी", "द्रौपदी", "श्याम", "krishna", "kanha", "kanhaiya", "radha", "govind", "gopala", "murlidhar"],
    playlistKeys: ["radha krishna", "krishna"]
  },
  {
    id: "ram",
    name: "Ram Bhajans",
    hindi: "राम भजन",
    icon: "bow",
    accent: "#fb923c",
    description: "Shri Ram, Sita Mata, Ayodhya & Sitaram",
    keys: ["राम", "सियाराम", "सीताराम", "अयोध्या", "रघुवर", "जनक", "ram ji", "shri ram", "siyaram", "sitaram", "ayodhya", "raghunandan", "rama"],
    playlistKeys: ["ram ji", "ram"]
  },
  {
    id: "hanuman",
    name: "Hanuman Bhajans",
    hindi: "हनुमान भजन",
    icon: "gada",
    accent: "#f97316",
    description: "Bajrangbali, Balaji, Pawanputra & Hanuman Ji",
    keys: ["हनुमान", "बजरंग", "बजरंगबली", "बालाजी", "पवनपुत्र", "अंजनी", "hanuman", "bajrang", "bajrangbali", "balaji", "maruti"],
    playlistKeys: ["bajrangbali", "hanuman", "balaji"]
  },
  {
    id: "ganesh",
    name: "Ganesh Bhajans",
    hindi: "गणेश भजन",
    icon: "om",
    accent: "#fbbf24",
    description: "Ganpati Bappa, Gajanand, Vignaharta & Shri Ganesh",
    keys: ["गणेश", "गणपति", "गजानन", "विनायक", "लंबोदर", "ganesh", "ganpati", "gajanand", "vinayak", "bappa"],
    playlistKeys: ["ganpati", "ganesh"]
  },
  {
    id: "lakshmi",
    name: "Lakshmi Mata Bhajans",
    hindi: "लक्ष्मी माता भजन",
    icon: "lotus",
    accent: "#facc15",
    description: "Maa Lakshmi, Dhanteras, Diwali & Vaibhav Lakshmi",
    keys: ["लक्ष्मी", "लक्ष्मी माता", "महालक्ष्मी", "दीपावली", "दिवाली", "धनतेरस", "क्षीरसागर", "lakshmi", "laxmi", "mahalakshmi", "diwali", "dhanteras"],
    playlistKeys: ["lakshmi", "dhanteras", "diwali"]
  },
  {
    id: "saraswati",
    name: "Saraswati Mata Bhajans",
    hindi: "सरस्वती माता भजन",
    icon: "veena",
    accent: "#e2e8f0",
    description: "Maa Saraswati, Sharda, Veena Vadini & Basant Panchami",
    keys: ["सरस्वती", "शारदा", "वीणा", "हंसवाहिनी", "saraswati", "sharda", "veena", "basant"],
    playlistKeys: ["saraswati"]
  },
  {
    id: "khatu_shyam",
    name: "Khatu Shyam Bhajans",
    hindi: "खाटू श्याम भजन",
    icon: "crown",
    accent: "#f6c453",
    description: "Baba Shyam, Khatu Naresh, Haare Ka Sahara & Barbareek",
    keys: ["खाटू", "खाटू श्याम", "बर्बरीक", "हारे का सहारा", "शीश के दानी", "श्याम बाबा", "khatu", "shyam baba", "khatu shyam", "barbareek", "ringas"],
    playlistKeys: ["khatu shyam", "khatu"]
  },
  {
    id: "regional",
    name: "Regional Devotional Songs",
    hindi: "क्षेत्रीय भक्ति लोकगीत",
    icon: "folk",
    accent: "#2dd4bf",
    description: "Haryanvi, Rajasthani, Punjabi, Bhojpuri, Chhath & Tulunadu folk bhakti",
    keys: ["हरियाणवी", "राजस्थानी", "पंजाबी", "भोजपुरी", "लोकगीत", "लोकभजन", "देसी", "छठ", "लोकदेवता", "तेजाजी", "गोगाजी", "भैरू", "भैरूबाबा", "haryanvi", "rajasthani", "punjabi", "lokgeet", "folk", "tulunadu", "daiva", "chhath", "bhairu", "bhairav"],
    playlistKeys: ["punjabi", "chhath", "bhairu", "lokdevta", "sadhu"]
  },
  {
    id: "shorts",
    name: "Shorts",
    hindi: "भक्ति शॉर्ट्स",
    icon: "bolt",
    accent: "#ec4899",
    description: "Vertical devotional Shorts from @SandeepSonicStudio",
    type: "special"
  },
  {
    id: "long_videos",
    name: "Long Videos",
    hindi: "पूर्ण भक्ति वीडियो",
    icon: "film",
    accent: "#818cf8",
    description: "Full-length devotional songs, kathas & bhajans",
    type: "special"
  },
  {
    id: "recommended",
    name: "Recommended Videos",
    hindi: "आपके लिए अनुशंसित",
    icon: "heart",
    accent: "#f472b6",
    description: "Personalized from your listening & favorite history",
    type: "special"
  },
  {
    id: "most_viewed",
    name: "Most Viewed Videos",
    hindi: "सर्वाधिक देखे गए",
    icon: "flame",
    accent: "#fb923c",
    description: "Ranked by real YouTube channel view counts",
    type: "special"
  },
  {
    id: "recently_played",
    name: "Recently Played",
    hindi: "हाल ही में सुना गया",
    icon: "history",
    accent: "#22d3ee",
    description: "Continue listening where you left off",
    type: "special"
  }
];

window.SSS_FESTIVAL_KEYS = [
  "नवरात्रि", "navratri", "दिवाली", "दीपावली", "diwali", "धनतेरस", "dhanteras",
  "छठ", "chhath", "गोवर्धन", "govardhan", "तुलसी विवाह", "tulsi vivah",
  "करवा चौथ", "karva chauth", "अहोई", "ahoi", "जन्मोत्सव", "विवाह", "उत्सव",
  "holi", "होली", "mahashivratri", "शिवरात्रि", "janmashtami", "जन्माष्टमी", "ram navami"
];

/**
 * Matches a video against a category using real metadata + playlist membership.
 */
window.classifyVideoCategories = function classifyVideoCategories(video, playlists = [], videoToPlaylists = {}) {
  if (!video) return ["all"];
  const titleDescTags = `${video.title || ""} ${video.description || ""} ${(video.tags || []).join(" ")}`.toLowerCase();
  const memberPlaylistIds = videoToPlaylists[video.id] || [];
  const memberPlaylistTitles = memberPlaylistIds
    .map((pid) => playlists.find((p) => p.id === pid)?.title || "")
    .join(" ")
    .toLowerCase();

  const matched = new Set(["all"]);

  if (video.isShort) {
    matched.add("shorts");
  } else {
    matched.add("long_videos");
  }

  for (const cat of window.SSS_CATEGORIES) {
    if (cat.type === "special") continue;
    const keywordHit = (cat.keys || []).some((k) => {
      const kl = k.toLowerCase();
      // Short ASCII keywords like "ram" should use word boundaries so "shriram" works while "program" doesn't false-match
      if (/^[a-z]{2,4}$/.test(kl)) {
        const rx = new RegExp(`(^|[^a-z])${kl}([^a-z]|$)`, "i");
        return rx.test(titleDescTags);
      }
      return titleDescTags.includes(kl);
    });
    const playlistHit =
      memberPlaylistTitles &&
      (cat.playlistKeys || []).some((pk) => memberPlaylistTitles.includes(pk.toLowerCase()));

    if (keywordHit || playlistHit) {
      matched.add(cat.id);
    }
  }

  return Array.from(matched);
};
