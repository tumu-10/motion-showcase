export const automationTemplateStrings = {
  en: {
    rentDue7: "Your rent for {property} · {unit} is due in 7 days: {amount}.",
    rentDue2: "Your rent for {property} · {unit} is due in 2 days: {amount}.",
    rentDueToday: "Your rent for {property} · {unit} is due today: {amount}.",
    rentOverdue: "Your rent for {property} · {unit} is {days} days overdue: {amount}.",
    receiptReady: "Your rent payment receipt for {property} · {unit} is ready.",
    monthlyStatement:
      "Your {period} rent statement for {property} · {unit} is ready. Paid: {paid}; balance: {outstanding}.",
    ownerReport:
      "Your {period} owner report is ready: {collected} collected, {outstanding} outstanding, {expenses} expenses, occupancy {occupancy}.",
    maintenanceAcknowledged:
      "We received your repair report: {complaint}. We are arranging a response.",
    maintenanceNudge: "Reminder: the response target for {complaint} is approaching.",
    resolutionCheck: "Has this repair been resolved to your satisfaction? {complaint}",
    leaseEnding: "The lease for {property} · {unit} ends in 60 days. Review the tenancy.",
    rentReview:
      "A rent review may be eligible for {property} · {unit}. Review the draft before sending.",
    depositRefund: "A deposit refund for {property} · {unit} needs your review.",
    dailyDigest:
      "Today Propatiz sent {reminders} reminders, matched {matches} payments, and needs your approval on {approvals} items.",
    vacancyNotice: "A rental unit may be available at {property}. View details and apply.",
  },
  lg: {
    rentDue7: "Obupangisa bwo ku {property} · {unit} bulina kusasulwa mu nnaku 7: {amount}.",
    rentDue2: "Obupangisa bwo ku {property} · {unit} bulina kusasulwa mu nnaku 2: {amount}.",
    rentDueToday: "Obupangisa bwo ku {property} · {unit} bulina kusasulwa leero: {amount}.",
    rentOverdue:
      "Obupangisa bwo ku {property} · {unit} bumaze ennaku {days} nga tebunnasasulwa: {amount}.",
    receiptReady: "Ekiwandiiko ky'okusasula obupangisa ku {property} · {unit} kituuse.",
    monthlyStatement:
      "Ekiwandiiko ky'obupangisa ekya {period} ku {property} · {unit} kituuse. Bisasuddwa: {paid}; ebikyaliwo: {outstanding}.",
    ownerReport:
      "Lipoota yo eya {period} etuuse: {collected} zaasoboddwa, {outstanding} zikyalindiriddwa, {expenses} zeebisale, abantu {occupancy}.",
    maintenanceAcknowledged:
      "Tufuna okwemulugunya kwo ku kuddaabiriza: {complaint}. Tuteekateeka okuddamu.",
    maintenanceNudge: "Jjukira: ekiseera eky'okuddamu ku {complaint} kinaatera okuggwaako.",
    resolutionCheck: "Okuddaabiriza kuno kumaliddwa bulungi? {complaint}",
    leaseEnding:
      "Endagaano y'obupangisa eya {property} · {unit} eggwa mu nnaku 60. Kebera ebikwata ku kupangisa.",
    rentReview:
      "Obudde bw'okukebera obupangisa bwa {property} · {unit} buyinza okuba butuuse. Kebera ebbaluwa nga tonnagisindika.",
    depositRefund: "Okuddiza omubanja gwa {property} · {unit} kwetaaga okwekebejjebwa.",
    dailyDigest:
      "Leero Propatiz yasindise ebigambo ebikujjukiza {reminders}, yakwataganyizza okusasula {matches}, era erina ebintu {approvals} ebyetaaga okukkirizibwa.",
    vacancyNotice:
      "Ekifo eky'okupangisa kiyinza okuba nga kiriwo ku {property}. Laba ebisingawo era osabe.",
  },
} as const;

export type AutomationLocale = keyof typeof automationTemplateStrings;
export type AutomationTemplateKey = keyof (typeof automationTemplateStrings)["en"];
