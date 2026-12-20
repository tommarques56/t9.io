set(T9_REPO_ROOT "${CMAKE_CURRENT_LIST_DIR}/../../../../..")
set(T9_GHOSTTY_JNILIBS "${T9_REPO_ROOT}/apps/mobile/modules/t9-terminal/android/src/main/jniLibs")

add_library(t9-ghostty-vt SHARED IMPORTED)
set_target_properties(
  t9-ghostty-vt
  PROPERTIES IMPORTED_LOCATION "${T9_GHOSTTY_JNILIBS}/${ANDROID_ABI}/libghostty-vt.so"
)

target_include_directories(
  T9Terminal
  PRIVATE "${T9_REPO_ROOT}/native/libghostty-vt/include"
)

target_link_libraries(T9Terminal t9-ghostty-vt log)

# T9Terminal is linked into NitroUIRuntime as a STATIC archive without --whole-archive,
# so lld drops T9TerminalJni.cpp.o because its Java_* JNI exports are only resolved via dlsym.
target_sources(
  NitroUIRuntime
  PRIVATE "${CMAKE_CURRENT_LIST_DIR}/src/main/cpp/T9TerminalJni.cpp"
)
target_include_directories(
  NitroUIRuntime
  PRIVATE "${T9_REPO_ROOT}/native/libghostty-vt/include"
)
target_link_libraries(NitroUIRuntime PRIVATE t9-ghostty-vt log)
