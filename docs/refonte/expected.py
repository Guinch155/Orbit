from decimal import Decimal as D, getcontext
getcontext().prec = 40
q=lambda x: D(x).quantize(D("0.01"))
# ── Quantités attendues aujourd'hui
atom_binance = D(100) - D("59.99") - D("0.01")
atom_hub_hist = D("59.99") + 2 + 3 - 10          # historique du Hub
atom_unknown = D("69.99") - atom_hub_hist          # solde réel − historique
eth = D(1) - D("0.5"); bnb = D("0.05") - D("0.01"); osmo = D(200); tokenx = D(50)
atom = atom_binance + atom_hub_hist + atom_unknown
# ── Valeur actuelle (cours actuels) ; TOKENX sans cours : « prix manquant », pas 0
value = atom*8 + eth*2000 + bnb*300 + osmo*D("0.5")
# ── Euros versés (sortis de la banque) et récupérés
paid = D(1000)+5 + D("12.5") + 1500
recovered = D(1000) - 1
versed_net = paid - recovered
# ── PRU : coût moyen pondéré, frais inclus, rewards à 0 €, report du coût dans les échanges
Q, C = D(100), D(1005)                       # ATOM achetés, frais compris
fee = D("0.01"); C -= fee*C/Q; Q -= fee      # frais de retrait payés en ATOM
Q += 2; Q += 3                               # rewards : coût 0
swap_cost = D(10)*C/Q; C -= swap_cost; Q -= 10
atom_known_q, atom_cost = Q, C
bnb_unit = D("12.5")/D("0.05"); bnb_fee_cost = D("0.01")*bnb_unit
eth_cost = D(1500) + bnb_fee_cost            # frais payés en BNB inclus
eth_out = eth_cost*D("0.5"); eth_cost_left = eth_cost - eth_out
realized_eth = recovered - eth_out
bnb_cost = D("12.5") - bnb_fee_cost
osmo_cost = swap_cost
# ── Fiscalité 2023 (2086) : C = prix de cession, PTA = euros versés avant la cession,
#    V = valeur globale juste avant (cours du 01/08/2023), hors les 15 ATOM d'origine inconnue
C2086 = D(1000); fees = D(1); Cnet = C2086 - fees
V = (atom_binance + atom_hub_hist)*9 + D(1)*1800 + bnb*230 + osmo*D("0.4")
PTA = paid
frac = PTA*C2086/V
PV = Cnet - frac
V_with_unknown = V + atom_unknown*9
PV_with_unknown = Cnet - PTA*C2086/V_with_unknown
rows = {
 "ATOM total": atom, "dont origine inconnue (coût manquant)": atom_unknown, "ETH": eth, "BNB": bnb, "OSMO": osmo, "TOKENX (sans cours)": tokenx,
 "Valeur actuelle (hors TOKENX)": q(value), "Euros versés (achats, frais compris)": q(paid), "Euros récupérés (vente nette)": q(recovered),
 "Versé net": q(versed_net), "Résultat = valeur − versé net": q(value - versed_net),
 "Coût ATOM (lots connus)": q(atom_cost), "Quantité ATOM à coût connu": atom_known_q, "PRU ATOM (lots connus)": (atom_cost/atom_known_q).quantize(D("0.0001")),
 "Coût OSMO (reporté de l'ATOM)": q(osmo_cost), "PRU OSMO": (osmo_cost/osmo).quantize(D("0.000001")),
 "Coût ETH (frais BNB inclus)": q(eth_cost), "PRU ETH restant": q(eth_cost_left/eth), "Plus-value réalisée ETH (suivi)": q(realized_eth),
 "Coût BNB restant": q(bnb_cost), "PRU BNB": q(bnb_cost/bnb),
 "2086 · prix de cession": q(C2086), "2086 · frais": q(fees), "2086 · valeur globale V": q(V), "2086 · PTA": q(PTA),
 "2086 · fraction de PTA": q(frac), "2086 · plus-value": q(PV), "2086 · PTA restant": q(PTA-frac),
 "2086 · variante : V avec les 15 ATOM": q(V_with_unknown), "2086 · variante : plus-value": q(PV_with_unknown),
}
for k,v in rows.items(): print(f"{k}\t{v}")
