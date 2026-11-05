cmake_minimum_required(VERSION 4.0)

find_package(cmake-bare REQUIRED PATHS node_modules/cmake-bare)
find_package(cmake-fetch REQUIRED PATHS node_modules/cmake-fetch)
find_package(cmake-harden REQUIRED PATHS node_modules/cmake-harden)

project(bare_bluetooth_win32 C CXX)

fetch_package("github:holepunchto/libjstl#10d4e11")

add_bare_module(bare_bluetooth_win32)

harden(${bare_bluetooth_win32})

target_sources(
  ${bare_bluetooth_win32}
  PRIVATE
    binding.cc
)

target_link_libraries(
  ${bare_bluetooth_win32}
  PRIVATE
    jstl
    WindowsApp
)
