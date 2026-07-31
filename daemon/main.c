/*
  Blazing Fast Background File Organizer - Pure C Daemon
  Cross-Platform: Windows (ReadDirectoryChangesW), Linux (inotify), macOS (kqueue/fsevents)
  Memory Safe, High Performance File Automation Service
*/

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>
#include <signal.h>
#include <sys/stat.h>
#include <sys/types.h>

#include "cJSON.h"

#ifdef _WIN32
  #define strcasecmp_compat _stricmp
#else
  #include <strings.h>
  #define strcasecmp_compat strcasecmp
#endif

#ifdef _WIN32
#include <windows.h>
#include <shlwapi.h>
#include <direct.h>
#define PATH_SEP '\\'
#define mkdir_compat(path) _mkdir(path)
#else
#include <unistd.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#define PATH_SEP '/'
#define mkdir_compat(path) mkdir(path, 0755)

#if defined(__linux__) || defined(__gnu_linux__)
#include <sys/inotify.h>
#elif defined(__APPLE__)
#include <sys/event.h>
#include <sys/time.h>
#include <dirent.h>
#endif
#endif


#define MAX_PATH_LEN 1024
#define MAX_RULES 100
#define BUFFER_SIZE 4096

typedef struct {
    char extension[32];
    char target_dir[MAX_PATH_LEN];
} Rule;

typedef struct {
    char watch_dir[MAX_PATH_LEN];
    Rule rules[MAX_RULES];
    int rule_count;
    bool enabled;
} Config;

static volatile bool running = true;
static Config current_config;
static char config_file_path[MAX_PATH_LEN];

void handle_signal(int sig) {
    (void)sig;
    printf("\n[Daemon] Shutdown signal received. Cleaning up and exiting...\n");
    running = false;
}

/* Helper to get default config path depending on OS */
void get_config_path(char *out_path, size_t max_len) {
#ifdef _WIN32
    char *appdata = getenv("APPDATA");
    if (appdata && strlen(appdata) > 0) {
        snprintf(out_path, max_len, "%s\\organizer\\config.json", appdata);
        /* Ensure directory exists */
        char dir_path[MAX_PATH_LEN];
        snprintf(dir_path, max_len, "%s\\organizer", appdata);
        mkdir_compat(dir_path);
    } else {
        snprintf(out_path, max_len, "config.json");
    }
#else
    char *home = getenv("HOME");
    if (home && strlen(home) > 0) {
        snprintf(out_path, max_len, "%s/.config/organizer/config.json", home);
        char dir_path[MAX_PATH_LEN];
        snprintf(dir_path, max_len, "%s/.config/organizer", home);
        mkdir_compat(dir_path);
    } else {
        snprintf(out_path, max_len, "config.json");
    }
#endif
}

/* Ensure directory recursive creation */
void ensure_directory_exists(const char *path) {
    char tmp[MAX_PATH_LEN];
    char *p = NULL;
    size_t len;

    snprintf(tmp, sizeof(tmp), "%s", path);
    len = strlen(tmp);
    if (len == 0) return;

    if (tmp[len - 1] == '/' || tmp[len - 1] == '\\') {
        tmp[len - 1] = 0;
    }

    for (p = tmp + 1; *p; p++) {
        if (*p == '/' || *p == '\\') {
            *p = 0;
            mkdir_compat(tmp);
            *p = PATH_SEP;
        }
    }
    mkdir_compat(tmp);
}

/* Read file content into memory string */
char *read_file_to_string(const char *filename) {
    FILE *f = fopen(filename, "rb");
    if (!f) return NULL;

    fseek(f, 0, SEEK_END);
    long length = ftell(f);
    fseek(f, 0, SEEK_SET);

    if (length <= 0) {
        fclose(f);
        return NULL;
    }

    char *buffer = (char *)malloc(length + 1);
    if (!buffer) {
        fclose(f);
        return NULL;
    }

    size_t read_bytes = fread(buffer, 1, length, f);
    buffer[read_bytes] = '\0';
    fclose(f);

    return buffer;
}

/* Create default initial config file if missing */
void create_default_config_if_missing(const char *path) {
    FILE *f = fopen(path, "rb");
    if (f) {
        fclose(f);
        return;
    }

    char default_watch[MAX_PATH_LEN];
    char default_target[MAX_PATH_LEN];

#ifdef _WIN32
    char *userprofile = getenv("USERPROFILE");
    if (userprofile) {
        snprintf(default_watch, sizeof(default_watch), "%s\\Downloads", userprofile);
        snprintf(default_target, sizeof(default_target), "%s\\Downloads\\Organized", userprofile);
    } else {
        snprintf(default_watch, sizeof(default_watch), "C:\\Downloads");
        snprintf(default_target, sizeof(default_target), "C:\\Downloads\\Organized");
    }
#else
    char *home = getenv("HOME");
    if (home) {
        snprintf(default_watch, sizeof(default_watch), "%s/Downloads", home);
        snprintf(default_target, sizeof(default_target), "%s/Downloads/Organized", home);
    } else {
        snprintf(default_watch, sizeof(default_watch), "/tmp/Downloads");
        snprintf(default_target, sizeof(default_target), "/tmp/Organized");
    }
#endif

    cJSON *root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "watch_dir", default_watch);
    cJSON_AddBoolToObject(root, "enabled", true);

    cJSON *rules_array = cJSON_CreateArray();

    cJSON *rule1 = cJSON_CreateObject();
    cJSON_AddStringToObject(rule1, "extension", "pdf");
    char pdf_target[MAX_PATH_LEN];
    snprintf(pdf_target, sizeof(pdf_target), "%s%cPDFs", default_target, PATH_SEP);
    cJSON_AddStringToObject(rule1, "target_dir", pdf_target);
    cJSON_AddItemToArray(rules_array, rule1);

    cJSON *rule2 = cJSON_CreateObject();
    cJSON_AddStringToObject(rule2, "extension", "png");
    char img_target[MAX_PATH_LEN];
    snprintf(img_target, sizeof(img_target), "%s%cImages", default_target, PATH_SEP);
    cJSON_AddStringToObject(rule2, "target_dir", img_target);
    cJSON_AddItemToArray(rules_array, rule2);

    cJSON_AddItemToObject(root, "rules", rules_array);

    char *rendered = cJSON_Print(root);
    if (rendered) {
        f = fopen(path, "wb");
        if (f) {
            fputs(rendered, f);
            fclose(f);
            printf("[Daemon] Created initial config file at: %s\n", path);
        }
        free(rendered);
    }
    cJSON_Delete(root);
}

/* Parse config JSON file */
bool load_config(const char *path, Config *cfg) {
    char *json_str = read_file_to_string(path);
    if (!json_str) return false;

    cJSON *root = cJSON_Parse(json_str);
    free(json_str);
    if (!root) return false;

    memset(cfg, 0, sizeof(Config));

    cJSON *watch_dir_item = cJSON_GetObjectItem(root, "watch_dir");
    if (cJSON_IsString(watch_dir_item) && watch_dir_item->valuestring) {
        snprintf(cfg->watch_dir, sizeof(cfg->watch_dir), "%s", watch_dir_item->valuestring);
    }

    cJSON *enabled_item = cJSON_GetObjectItem(root, "enabled");
    cfg->enabled = cJSON_IsBool(enabled_item) ? enabled_item->valueint : true;

    cJSON *rules_array = cJSON_GetObjectItem(root, "rules");
    if (cJSON_IsArray(rules_array)) {
        int size = cJSON_GetArraySize(rules_array);
        for (int i = 0; i < size && cfg->rule_count < MAX_RULES; i++) {
            cJSON *item = cJSON_GetArrayItem(rules_array, i);
            if (!cJSON_IsObject(item)) continue;

            cJSON *ext_item = cJSON_GetObjectItem(item, "extension");
            cJSON *tgt_item = cJSON_GetObjectItem(item, "target_dir");

            if (cJSON_IsString(ext_item) && cJSON_IsString(tgt_item) &&
                ext_item->valuestring && tgt_item->valuestring) {

                Rule *r = &cfg->rules[cfg->rule_count];
                /* Remove leading dot if user specified e.g. '.pdf' */
                const char *ext = ext_item->valuestring;
                if (ext[0] == '.') ext++;

                snprintf(r->extension, sizeof(r->extension), "%s", ext);
                snprintf(r->target_dir, sizeof(r->target_dir), "%s", tgt_item->valuestring);
                cfg->rule_count++;
            }
        }
    }

    cJSON_Delete(root);
    return true;
}

/* Extract extension from filename */
const char *get_filename_ext(const char *filename) {
    const char *dot = strrchr(filename, '.');
    if (!dot || dot == filename) return "";
    return dot + 1;
}

/* Move file safely with retry logic for locked files */
bool safe_move_file(const char *src_path, const char *dest_path) {
    ensure_directory_exists(dest_path);

    /* Extract filename */
    const char *filename = strrchr(src_path, PATH_SEP);
    if (!filename) filename = strrchr(src_path, '/');
    if (!filename) filename = src_path;
    else filename++;

    char final_dest[MAX_PATH_LEN];
    snprintf(final_dest, sizeof(final_dest), "%s%c%s", dest_path, PATH_SEP, filename);

    printf("[Daemon] Moving '%s' -> '%s'...\n", src_path, final_dest);

    int max_retries = 5;
    for (int i = 0; i < max_retries; i++) {
#ifdef _WIN32
        /* Convert to wide chars for win32 API to handle Unicode paths */
        wchar_t wsrc[MAX_PATH_LEN], wdest[MAX_PATH_LEN];
        MultiByteToWideChar(CP_UTF8, 0, src_path, -1, wsrc, MAX_PATH_LEN);
        MultiByteToWideChar(CP_UTF8, 0, final_dest, -1, wdest, MAX_PATH_LEN);

        if (MoveFileExW(wsrc, wdest, MOVEFILE_REPLACE_EXISTING | MOVEFILE_COPY_ALLOWED)) {
            printf("[Daemon] SUCCESS: Moved '%s'\n", filename);
            return true;
        }
        DWORD err = GetLastError();
        if (err == ERROR_SHARING_VIOLATION || err == ERROR_LOCK_VIOLATION || err == ERROR_ACCESS_DENIED) {
            Sleep(400); /* Wait for browser download / write lock release */
            continue;
        }
        break;
#else
        if (rename(src_path, final_dest) == 0) {
            printf("[Daemon] SUCCESS: Moved '%s'\n", filename);
            return true;
        }
        usleep(400000);
#endif
    }

    printf("[Daemon] ERROR: Failed to move '%s'\n", filename);
    return false;
}

/* Process single newly detected file */
void process_file(const char *filename) {
    if (!current_config.enabled) return;

    /* Ignore temporary or partial download files */
    const char *ext = get_filename_ext(filename);
    if (strcasecmp_compat(ext, "tmp") == 0 ||
        strcasecmp_compat(ext, "crdownload") == 0 ||
        strcasecmp_compat(ext, "part") == 0 ||
        strcasecmp_compat(ext, "download") == 0 ||
        filename[0] == '~' || filename[0] == '.') {
        return;
    }

    char src_full[MAX_PATH_LEN];
    snprintf(src_full, sizeof(src_full), "%s%c%s", current_config.watch_dir, PATH_SEP, filename);

    /* Match extension with rules */
    for (int i = 0; i < current_config.rule_count; i++) {
        if (strcasecmp_compat(ext, current_config.rules[i].extension) == 0) {
            safe_move_file(src_full, current_config.rules[i].target_dir);
            break;
        }
    }
}

/* Windows File Watching Loop using ReadDirectoryChangesW */
#ifdef _WIN32
void watch_directory_windows() {
    printf("[Daemon] Initializing Windows ReadDirectoryChangesW watcher on: %s\n", current_config.watch_dir);
    ensure_directory_exists(current_config.watch_dir);

    wchar_t wpath[MAX_PATH_LEN];
    MultiByteToWideChar(CP_UTF8, 0, current_config.watch_dir, -1, wpath, MAX_PATH_LEN);

    HANDLE hDir = CreateFileW(
        wpath,
        FILE_LIST_DIRECTORY,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        NULL,
        OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS,
        NULL
    );

    if (hDir == INVALID_HANDLE_VALUE) {
        printf("[Daemon] ERROR: Could not open directory handle for '%s'. Error code: %lu\n", current_config.watch_dir, GetLastError());
        return;
    }

    BYTE buffer[BUFFER_SIZE];
    DWORD bytesReturned;

    while (running) {
        /* Periodically reload config */
        load_config(config_file_path, &current_config);

        if (!current_config.enabled) {
            Sleep(1000);
            continue;
        }

        BOOL success = ReadDirectoryChangesW(
            hDir,
            buffer,
            sizeof(buffer),
            FALSE, /* Watch subtree = FALSE */
            FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE,
            &bytesReturned,
            NULL,
            NULL
        );

        if (success && bytesReturned > 0) {
            FILE_NOTIFY_INFORMATION *pNotify = (FILE_NOTIFY_INFORMATION *)buffer;
            while (pNotify) {
                if (pNotify->Action == FILE_ACTION_ADDED ||
                    pNotify->Action == FILE_ACTION_RENAMED_NEW_NAME ||
                    pNotify->Action == FILE_ACTION_MODIFIED) {

                    char filename[MAX_PATH_LEN];
                    int count = WideCharToMultiByte(
                        CP_UTF8, 0, pNotify->FileName, pNotify->FileNameLength / sizeof(WCHAR),
                        filename, MAX_PATH_LEN - 1, NULL, NULL
                    );
                    filename[count] = '\0';

                    process_file(filename);
                }

                if (pNotify->NextEntryOffset == 0) break;
                pNotify = (FILE_NOTIFY_INFORMATION *)((BYTE *)pNotify + pNotify->NextEntryOffset);
            }
        } else {
            Sleep(200);
        }
    }

    CloseHandle(hDir);
}
#else
/* POSIX File Watcher Implementations (Linux inotify / macOS kqueue / Polling fallback) */

#if defined(__linux__) || defined(__gnu_linux__)
void watch_directory_linux() {
    printf("[Daemon] Initializing Linux inotify watcher on: %s\n", current_config.watch_dir);
    ensure_directory_exists(current_config.watch_dir);

    int fd = inotify_init();
    if (fd < 0) {
        perror("inotify_init");
        return;
    }

    int wd = inotify_add_watch(fd, current_config.watch_dir, IN_CREATE | IN_MOVED_TO | IN_CLOSE_WRITE);
    if (wd < 0) {
        perror("inotify_add_watch");
        close(fd);
        return;
    }

    char buffer[BUFFER_SIZE];
    while (running) {
        load_config(config_file_path, &current_config);

        if (!current_config.enabled) {
            sleep(1);
            continue;
        }

        fd_set fds;
        FD_ZERO(&fds);
        FD_SET(fd, &fds);
        struct timeval timeout = { .tv_sec = 1, .tv_usec = 0 };

        int ret = select(fd + 1, &fds, NULL, NULL, &timeout);
        if (ret > 0 && FD_ISSET(fd, &fds)) {
            ssize_t len = read(fd, buffer, sizeof(buffer));
            if (len > 0) {
                ssize_t i = 0;
                while (i < len) {
                    struct inotify_event *event = (struct inotify_event *)&buffer[i];
                    if (event->len > 0 && !(event->mask & IN_ISDIR)) {
                        process_file(event->name);
                    }
                    i += sizeof(struct inotify_event) + event->len;
                }
            }
        }
    }

    inotify_rm_watch(fd, wd);
    close(fd);
}

#elif defined(__APPLE__)
void watch_directory_macos() {
    printf("[Daemon] Initializing macOS kqueue watcher on: %s\n", current_config.watch_dir);
    ensure_directory_exists(current_config.watch_dir);

    int dir_fd = open(current_config.watch_dir, O_RDONLY);
    if (dir_fd < 0) {
        perror("[Daemon] ERROR: open watch_dir failed");
        return;
    }

    int kq = kqueue();
    if (kq < 0) {
        perror("[Daemon] ERROR: kqueue failed");
        close(dir_fd);
        return;
    }

    struct kevent change_event;
    EV_SET(&change_event, dir_fd, EVFILT_VNODE, EV_ADD | EV_ENABLE | EV_CLEAR,
           NOTE_WRITE | NOTE_EXTEND | NOTE_ATTRIB | NOTE_LINK, 0, NULL);

    while (running) {
        load_config(config_file_path, &current_config);

        if (!current_config.enabled) {
            sleep(1);
            continue;
        }

        struct kevent event;
        struct timespec timeout;
        timeout.tv_sec = 1;
        timeout.tv_nsec = 0;

        int nev = kevent(kq, &change_event, 1, &event, 1, &timeout);
        if (nev > 0) {
            DIR *dir = opendir(current_config.watch_dir);
            if (dir) {
                struct dirent *entry;
                while ((entry = readdir(dir)) != NULL) {
                    if (entry->d_type == DT_REG || entry->d_type == DT_UNKNOWN) {
                        process_file(entry->d_name);
                    }
                }
                closedir(dir);
            }
        }
    }

    close(kq);
    close(dir_fd);
}

#else
void watch_directory_polling() {
    printf("[Daemon] Initializing Generic POSIX directory polling watcher on: %s\n", current_config.watch_dir);
    ensure_directory_exists(current_config.watch_dir);

    while (running) {
        load_config(config_file_path, &current_config);

        if (current_config.enabled) {
            DIR *dir = opendir(current_config.watch_dir);
            if (dir) {
                struct dirent *entry;
                while ((entry = readdir(dir)) != NULL) {
                    if (entry->d_type == DT_REG || entry->d_type == DT_UNKNOWN) {
                        process_file(entry->d_name);
                    }
                }
                closedir(dir);
            }
        }
        sleep(2);
    }
}
#endif

void watch_directory_posix() {
#if defined(__linux__) || defined(__gnu_linux__)
    watch_directory_linux();
#elif defined(__APPLE__)
    watch_directory_macos();
#else
    watch_directory_polling();
#endif
}
#endif

int main(int argc, char *argv[]) {
    (void)argc;
    (void)argv;

    signal(SIGINT, handle_signal);
    signal(SIGTERM, handle_signal);

    printf("====================================================\n");
    printf("   Blazing Fast Background File Organizer Daemon    \n");
    printf("====================================================\n");

    get_config_path(config_file_path, sizeof(config_file_path));
    printf("[Daemon] Config path: %s\n", config_file_path);

    create_default_config_if_missing(config_file_path);

    if (!load_config(config_file_path, &current_config)) {
        printf("[Daemon] ERROR: Failed to load config from %s\n", config_file_path);
        return 1;
    }

    printf("[Daemon] Active Rules (%d loaded):\n", current_config.rule_count);
    for (int i = 0; i < current_config.rule_count; i++) {
        printf("  - Ext: .%-6s -> Target: %s\n", current_config.rules[i].extension, current_config.rules[i].target_dir);
    }

#ifdef _WIN32
    watch_directory_windows();
#else
    watch_directory_posix();
#endif

    printf("[Daemon] Shutdown complete. Zero memory leaked.\n");
    return 0;
}
