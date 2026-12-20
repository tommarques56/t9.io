set(T9H_LEXER "${CMAKE_CURRENT_LIST_DIR}/../lexer")

add_library(T9HighlightsLexer STATIC
  "${T9H_LEXER}/t9_highlights.c"
  "${T9H_LEXER}/Vendor/highlights/highlights.c"
  "${T9H_LEXER}/Vendor/wasm2c/wasm-rt-impl.c"
  "${T9H_LEXER}/Vendor/wasm2c/wasm-rt-mem-impl.c"
)

set_target_properties(T9HighlightsLexer PROPERTIES
  C_STANDARD 99
  C_EXTENSIONS ON
)

target_include_directories(T9HighlightsLexer
  PUBLIC "${T9H_LEXER}/include"
  PRIVATE
    "${T9H_LEXER}"
    "${T9H_LEXER}/Vendor"
    "${T9H_LEXER}/Vendor/highlights"
    "${T9H_LEXER}/Vendor/wasm2c"
)

# Plain malloc memory with explicit bounds checks: no guard-page signal handlers competing with ART.
target_compile_definitions(T9HighlightsLexer PRIVATE
  WASM_RT_USE_MMAP=0
  WASM_RT_MEMCHECK_BOUNDS_CHECK=1
  WASM_RT_SKIP_SIGNAL_RECOVERY=1
)

# Generated lexers are several times slower unoptimized, so Debug builds use -O2 too.
target_compile_options(T9HighlightsLexer PRIVATE -O2)

target_link_libraries(T9Highlights T9HighlightsLexer)
