/**
 * The designations the office uses, each with the salary most of its people
 * are paid. Read from the staff register of 20 Nov 2026 (salary_by_designation).
 *
 * A salary is listed only where more than half of the designation's people are
 * on one amount. Ties, a bare plurality (Operator: 55,000 for 9 of 61) and a
 * single person say nothing about what a new joiner is offered, so those carry
 * no salary and the form leaves the figure for the office to type.
 *
 * `aliases` are the spellings found in the register ("ASIST.", "OPT"); a person
 * already saved under one is matched to the merged name.
 */
export interface ListedDesignation {
  name: string;
  salary: number | null;
  aliases: readonly string[];
}

export const DESIGNATIONS: readonly ListedDesignation[] = [
  { name: "Helper", salary: 25000, aliases: ["HELP", "HELPER", "Helper"] },
  { name: "Operator", salary: null, aliases: ["OPERATOR", "OPT", "OPT."] },
  { name: "Assistant", salary: null, aliases: ["ASIST", "ASIST.", "ASST", "Asist."] },
  { name: "S/Man", salary: null, aliases: ["S MAN", "S/M", "S/MAM", "S/MAN", "S/Man"] },
  { name: "Assistant Operator", salary: 40500, aliases: ["ASIST OPT.", "Assistant Operator"] },
  { name: "Fanman", salary: null, aliases: ["F MAN", "Fanman"] },
  { name: "Checker", salary: 27000, aliases: ["CHECKER"] },
  { name: "Designer", salary: null, aliases: ["DESIGNER", "Designer"] },
  { name: "Loader", salary: null, aliases: ["LOADER", "Loader"] },
  { name: "Fitter", salary: 42780, aliases: ["FITTER", "Fitter"] },
  { name: "Head Operator (H OPT)", salary: null, aliases: ["H OPT", "H OPT."] },
  { name: "Incharge", salary: null, aliases: ["INCHARG", "INCHARGE", "Incharge"] },
  { name: "Supervisor", salary: null, aliases: ["SUPERVISOR"] },
  { name: "H MAN", salary: null, aliases: ["H MAN"] },
  { name: "Mandi Man", salary: null, aliases: ["MANDI MAN"] },
  { name: "Accountant", salary: null, aliases: ["Accountant"] },
  { name: "Tracer", salary: null, aliases: ["Tracer"] },
  { name: "Electrician", salary: null, aliases: ["Electrition"] },
  { name: "M MAN", salary: 32670, aliases: ["M MAN"] },
  { name: "Production", salary: null, aliases: ["Production"] },
  { name: "Shift Incharge", salary: 90000, aliases: ["SHIF INCHARG"] },
  { name: "Company Security", salary: null, aliases: ["COMPANY SECURITY"] },
  { name: "K/Man", salary: 50000, aliases: ["K/MAN", "K/Man"] },
  { name: "Munshi", salary: null, aliases: ["Munshi"] },
  { name: "P/Man", salary: 25000, aliases: ["P MAN", "P/Man"] },
  { name: "ACM", salary: 30250, aliases: ["ACM"] },
  { name: "APM", salary: 66550, aliases: ["APM"] },
  { name: "C MAN", salary: 44770, aliases: ["C MAN"] },
  { name: "C-LOADER", salary: 25000, aliases: ["C-LOADER"] },
  { name: "Color Man", salary: 40260, aliases: ["COLOR MAN"] },
  { name: "EXPOSER", salary: null, aliases: ["EXPOSER"] },
  { name: "Gate Sup.", salary: null, aliases: ["Gate Sup."] },
  { name: "Gazanaman", salary: 35430, aliases: ["Gazanaman"] },
  { name: "H MANDI", salary: 25000, aliases: ["H MANDI"] },
  { name: "Manager", salary: 110000, aliases: ["Manager"] },
  { name: "Master", salary: null, aliases: ["MASTER"] },
  { name: "PUMP MAN", salary: 25500, aliases: ["PUMP MAN"] },
  { name: "Sweeper", salary: null, aliases: ["SWEEPER", "Sweeper"] },
  { name: "Admin", salary: null, aliases: ["Admin"] },
  { name: "Assistant PPC", salary: null, aliases: ["ASIST. PPC"] },
  { name: "B/M", salary: null, aliases: ["B/M"] },
  { name: "BARKI", salary: null, aliases: ["BARKI"] },
  { name: "CEO", salary: null, aliases: ["CEO"] },
  { name: "Coal Mun.", salary: null, aliases: ["Coal Mun."] },
  { name: "Cook", salary: null, aliases: ["Cook"] },
  { name: "Driver", salary: null, aliases: ["Driver"] },
  { name: "Engineer", salary: null, aliases: ["ENG."] },
  { name: "F Master", salary: null, aliases: ["F MASTER"] },
  { name: "G Opt.", salary: null, aliases: ["G Opt."] },
  { name: "G S 54", salary: null, aliases: ["G S 54"] },
  { name: "GM", salary: null, aliases: ["GM"] },
  { name: "IT", salary: null, aliases: ["IT"] },
  { name: "Lab.Asst.", salary: null, aliases: ["Lab.Asst."] },
  { name: "Mark Man", salary: null, aliases: ["Mark Man"] },
  { name: "MASJID", salary: null, aliases: ["MASJID"] },
  { name: "Motor Winder", salary: null, aliases: ["Motor Vinder"] },
  { name: "Office Boy", salary: null, aliases: ["Office Boy"] },
  { name: "PPC.", salary: null, aliases: ["PPC."] },
  { name: "Purchaser", salary: null, aliases: ["Purchser"] },
  { name: "S Sup.", salary: null, aliases: ["S Sup."] },
  { name: "Software", salary: null, aliases: ["SOFT WEAR"] },
  { name: "Store Keeper", salary: null, aliases: ["Stor keper"] },
  { name: "Turner", salary: null, aliases: ["Turner"] },
  { name: "Welder", salary: null, aliases: ["Welder"] },
]
