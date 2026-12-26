/**
 * Full-width submit button that disables itself and shows text while loading.
 */
export default function SubmitButton({ loading, loadingText, children }) {
  return (
    <button
      disabled={loading}
      className="bg-primary hover:bg-primary-dark rounded-xl text-white font-bold w-full py-3"
    >
      {loading ? loadingText : children}
    </button>
  );
}
