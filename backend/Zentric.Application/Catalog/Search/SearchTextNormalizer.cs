using System;
using System.Collections.Generic;
using System.Text;

namespace Zentric.Application.Catalog.Search
{
    /// <summary>
    /// Plegado del texto de busqueda del catalogo (ZEN-INC-1).
    ///
    /// PostgreSQL no pliega acentos: <c>lower('Á')</c> da <c>á</c>, no <c>a</c>, de modo que
    /// <c>camara</c> no encontraria <c>cámara</c>. Esta capa deja la consulta en la misma forma
    /// que el repositorio aplana en SQL. Es pura a proposito: no conoce EF, ni la base, ni el
    /// contrato HTTP.
    ///
    /// v1 pliega SOLO el alfabeto español (á é í ó ú ü ñ), que es exactamente el conjunto que
    /// reemplaza el SQL. No se promete Latin general: <c>ö</c>, <c>ç</c> o <c>ã</c> quedan
    /// intactos (eso exigiria <c>unaccent</c> + migracion y queda fuera de alcance).
    /// </summary>
    public static class SearchTextNormalizer
    {
        /// <summary>Tope del contrato: mas de ocho tokens no aporta y alarga la consulta.</summary>
        private const int MaxTokens = 8;

        /// <summary>
        /// Baja a minusculas y pliega los diacriticos del alfabeto español: <c>"Cámara"</c> da
        /// <c>"camara"</c>, <c>"Niño"</c> da <c>"nino"</c>. El reemplazo es uno a uno con el que
        /// hace el SQL (<c>replace</c> de <c>á é í ó ú ü ñ</c>), de modo que ambos lados del
        /// filtro quedan en la misma forma. Deuda v1 aceptada: <c>ñ→n</c> puede producir falsos
        /// positivos con palabras que solo se distinguen por la enie.
        /// </summary>
        public static string Fold(string value)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;

            return value.Normalize(NormalizationForm.FormC).ToLowerInvariant()
                .Replace('á', 'a').Replace('é', 'e').Replace('í', 'i')
                .Replace('ó', 'o').Replace('ú', 'u').Replace('ü', 'u').Replace('ñ', 'n');
        }

        /// <summary>
        /// Pliega y parte por todo lo que no sea letra o digito, sin duplicados, preservando el
        /// orden original y con tope de <see cref="MaxTokens"/>. <c>null</c> o solo espacios
        /// devuelven una lista vacia.
        /// </summary>
        public static IReadOnlyList<string> Tokenize(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return Array.Empty<string>();

            var folded = Fold(raw);
            var tokens = new List<string>(MaxTokens);
            var current = new StringBuilder();

            foreach (var character in folded)
            {
                if (char.IsLetterOrDigit(character))
                {
                    current.Append(character);
                    continue;
                }

                AddToken(tokens, current);
                if (tokens.Count == MaxTokens) return tokens;
            }

            AddToken(tokens, current);
            return tokens;
        }

        /// <summary>
        /// Tokens de <paramref name="raw"/> unidos por un espacio simple; <c>null</c> si no queda
        /// ninguno. Es la forma que baja al repositorio, que parte por espacio.
        /// </summary>
        public static string? NormalizeQuery(string? raw)
        {
            var tokens = Tokenize(raw);
            return tokens.Count == 0 ? null : string.Join(' ', tokens);
        }

        /// <summary>Cierra el token en curso y lo agrega si es nuevo; el tope se respeta aqui.</summary>
        private static void AddToken(List<string> tokens, StringBuilder current)
        {
            if (current.Length == 0) return;

            var token = current.ToString();
            current.Clear();
            if (tokens.Count < MaxTokens && !tokens.Contains(token))
            {
                tokens.Add(token);
            }
        }
    }
}
