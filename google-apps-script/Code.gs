/**
 * DAROU SALAM BUSINESS — enregistre chaque commande dans la feuille Google Sheet
 * et vous envoie un e-mail de notification.
 * Mode d'emploi : voir LISEZ-MOI.md, section « Recevoir les commandes dans Google Sheets ».
 */
const EMAIL_NOTIFICATION = "";   // ← mettez votre adresse e-mail ici (facultatif)

function doPost(e) {
  const feuille = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const c = JSON.parse(e.postData.contents);
  if (feuille.getLastRow() === 0) {
    feuille.appendRow(["N° commande", "Date", "Nom", "Téléphone", "Adresse", "Zone", "Paiement", "Produits", "Sous-total", "Code promo", "Réduction", "Livraison", "Total", "Statut"]);
  }
  feuille.appendRow([c.id, c.date, c.nom, c.telephone, c.adresse, c.zone, c.paiement, c.produits, c.sousTotal, c.codePromo, c.remise, c.livraison, c.total, "Nouvelle"]);
  if (EMAIL_NOTIFICATION) {
    MailApp.sendEmail(EMAIL_NOTIFICATION, "Nouvelle commande " + c.id,
      c.nom + " (" + c.telephone + ")\n" + c.produits + "\nTotal : " + c.total + " FCFA\n" + c.zone + " — " + c.adresse + "\nPaiement : " + c.paiement);
  }
  return ContentService.createTextOutput("ok");
}
