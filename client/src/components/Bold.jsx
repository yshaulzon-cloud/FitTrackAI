// A catalog sentence with one emphasised part, written "… **like this** …": the translator decides which words
// carry the emphasis and where they sit in the sentence.
export default function Bold({ text }) {
  return String(text || '').split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}
