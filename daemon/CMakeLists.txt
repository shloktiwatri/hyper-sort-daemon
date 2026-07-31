cmake_minimum_required(VERSION 3.10)
project(organizer_daemon C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)

add_executable(organizer-daemon main.c cJSON.c)

if(WIN32)
    target_link_libraries(organizer-daemon PRIVATE shlwapi)
endif()
