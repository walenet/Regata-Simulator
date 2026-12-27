# Regata-Simulator

Simulatore di guida della Fiat Regata 70 S su pista (Three.js, per telefono).

## Comandi
- **Chiave**, poi **D** (avanti), **N** o **R** (retromarcia), pedali **GAS** / **FRENO**, sterzo a sinistra.
- Frecce, 4 frecce, fari, notte, pioggia, tergicristalli, clacson.
- **Visuale**: esterna → guida fotografica → interni 3D (trascina per guardare) → comandi aria.
- **Foto**: riveste l'auto con le fotografie (portapacchi, copriruota bianchi, targa). Da fermi trascina per girarle intorno.
- **TEMP** e **ARIA** compaiono nella visuale comandi aria.

## Pista
Un anello disegnato dal codice (`pista.js`): guardrail, cordoli, colline, alberi, casali, tempo sul giro.
In curva troppo veloce l'auto allarga e le gomme fischiano; con la pioggia c'è meno aderenza.

## Motore
`motore.js`: coppia, 5 marce automatiche, resistenze. `suono-worklet.js`: suono del 4 cilindri sintetizzato dal vivo.

## Avvio
Serve un server web (per esempio GitHub Pages): aprendo `index.html` come file il modello non si carica.
`legacy.html` è la versione 2D precedente.
