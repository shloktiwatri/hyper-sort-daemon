# Makefile for C File Organizer Daemon
CC ?= gcc
CFLAGS ?= -O3 -Wall -Wextra -std=c99
LDFLAGS ?=

ifeq ($(OS),Windows_NT)
    TARGET = organizer-daemon.exe
    LDFLAGS += -lshlwapi
else
    TARGET = organizer-daemon
endif

SRCS = main.c cJSON.c
OBJS = $(SRCS:.c=.o)

all: $(TARGET)

$(TARGET): $(OBJS)
	$(CC) $(CFLAGS) -o $@ $(OBJS) $(LDFLAGS)

%.o: %.c
	$(CC) $(CFLAGS) -c $< -o $@

clean:
	rm -f $(OBJS) $(TARGET) organizer-daemon.exe

.PHONY: all clean
