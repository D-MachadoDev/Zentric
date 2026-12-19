using Xunit;
using Zentric.Application.Catalog.Search;

namespace Zentric.Tests.Application.Catalog
{
    /// <summary>
    /// Contrato del plegado de texto de busqueda (ZEN-INC-1).
    ///
    /// PostgreSQL no pliega acentos: <c>lower('Á')</c> da <c>á</c>, no <c>a</c>. Por eso la
    /// consulta se pliega en Application antes de bajar al repositorio, y el repositorio pliega
    /// la columna en SQL. Estas pruebas fijan la semantica de esa capa pura, sin DB ni EF.
    /// </summary>
    public class SearchTextNormalizerTests
    {
        [Fact(DisplayName = "Fold quita acentos y baja a minusculas")]
        public void Fold_RemovesAccentsAndLowercases()
        {
            Assert.Equal("camara", SearchTextNormalizer.Fold("Cámara"));
            Assert.Equal("nino", SearchTextNormalizer.Fold("Niño"));
        }

        [Theory]
        [InlineData("ca\u0301mara", "camara")]
        [InlineData("nin\u0303o", "nino")]
        [InlineData("u\u0308", "u")]
        public void NormalizeQuery_ComposesDecomposedSpanishCharacters(string input, string expected)
        {
            Assert.Equal(expected, SearchTextNormalizer.NormalizeQuery(input));
        }

        [Fact(DisplayName = "Fold pliega mayusculas acentuadas del español")]
        public void Fold_FoldsUppercaseSpanishAccents()
        {
            Assert.Equal("camara", SearchTextNormalizer.Fold("CÁMARA"));
            Assert.Equal("nandu", SearchTextNormalizer.Fold("ÑANDÚ"));
        }

        [Fact(DisplayName = "Fold deja intactos los diacriticos fuera del alfabeto español (v1)")]
        public void Fold_LeavesNonSpanishDiacriticsUntouched()
        {
            // Frontera del contrato: v1 solo pliega á é í ó ú ü ñ; ö no se convierte en o.
            Assert.Equal("cö", SearchTextNormalizer.Fold("Cö"));
        }

        [Fact(DisplayName = "Tokenize separa por no-alfanumericos y conserva el orden")]
        public void Tokenize_SplitsOnNonAlphanumericAndPreservesOrder()
        {
            Assert.Equal(new[] { "laptop", "16gb" }, SearchTextNormalizer.Tokenize("Laptop 16GB"));
            Assert.Equal(new[] { "laptop", "16gb" }, SearchTextNormalizer.Tokenize("laptop-16gb"));
        }

        [Fact(DisplayName = "Tokenize deduplica tokens plegados")]
        public void Tokenize_DeduplicatesFoldedTokens()
        {
            Assert.Equal(new[] { "camara" }, SearchTextNormalizer.Tokenize("Cámara, CÁMARA"));
        }

        [Fact(DisplayName = "Tokenize de null o solo espacios devuelve lista vacia")]
        public void Tokenize_NullOrBlank_ReturnsEmpty()
        {
            Assert.Empty(SearchTextNormalizer.Tokenize(null));
            Assert.Empty(SearchTextNormalizer.Tokenize("   "));
        }

        [Fact(DisplayName = "Tokenize corta en ocho tokens")]
        public void Tokenize_CapsAtEightTokens()
        {
            Assert.Equal(
                new[] { "a", "b", "c", "d", "e", "f", "g", "h" },
                SearchTextNormalizer.Tokenize("a b c d e f g h i j"));
        }

        [Fact(DisplayName = "NormalizeQuery pliega, recorta y une por espacio simple")]
        public void NormalizeQuery_FoldsTrimsAndJoins()
        {
            Assert.Equal("camara reflex", SearchTextNormalizer.NormalizeQuery("  Cámara   Réflex "));
        }

        [Fact(DisplayName = "NormalizeQuery devuelve null cuando no queda token")]
        public void NormalizeQuery_NoTokens_ReturnsNull()
        {
            Assert.Null(SearchTextNormalizer.NormalizeQuery(null));
            Assert.Null(SearchTextNormalizer.NormalizeQuery("   "));
        }
    }
}
