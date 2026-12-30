/**
 * Fiamme — di che colore diventa il fuoco con ogni elemento chimico.
 *
 * Una candela è gialla per la fuliggine, cioè carbonio incandescente. Un pizzico
 * di sale nella fiamma e il colore diventa quello del suo metallo: è il saggio
 * alla fiamma, e anche quello che colora i fuochi d'artificio. Il magnesio fa
 * eccezione: i suoi sali non colorano niente, è il metallo che brucia bianco.
 *
 * Per ogni elemento basta il colore della luce, in valori lineari e con il canale
 * più forte a 1: cuore e bordo della fiamma, cera e pavimento si ricavano da
 * quello negli shader.
 */
export const FIAMME = {
  candle: [1, 0.6, 0.25],
  lithium: [1, 0.46, 0.5],
  sodium: [1, 0.8, 0.3],
  potassium: [1, 0.62, 0.94],
  calcium: [1, 0.47, 0.16],
  strontium: [1, 0.38, 0.25],
  barium: [0.68, 1, 0.5],
  copper: [0.46, 1, 0.92],
  iron: [1, 0.8, 0.52],
  magnesium: [0.68, 0.85, 1],
};
