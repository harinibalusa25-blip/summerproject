/*
 * MAZE ESCAPE — weighted shortest path engine (C)
 * Dijkstra's algorithm over a square grid.
 * grid[r][c] == 0 means walkable; non-zero means wall.
 * Entering a normal cell costs 1; entering a weighted cell uses its supplied cost.
 *
 * Compile as a native test program with:
 *   gcc weighted_pathfinding.c -o weighted_pathfinding
 * This file is an algorithm reference for the C/DSA portion of the project.
 */
#include <stdio.h>
#include <stdlib.h>
#include <limits.h>

#define MAX_N 100
#define INF (INT_MAX / 4)

typedef struct { int r, c; } Point;

int dijkstra_weighted(
    int n,
    int grid[MAX_N][MAX_N],
    int weights[MAX_N][MAX_N],
    Point start,
    Point goal,
    Point output[MAX_N * MAX_N],
    int *total_cost
) {
    int dist[MAX_N][MAX_N], visited[MAX_N][MAX_N] = {{0}};
    Point parent[MAX_N][MAX_N];
    const int dr[4] = {-1, 1, 0, 0};
    const int dc[4] = {0, 0, -1, 1};

    if (n <= 0 || n > MAX_N || start.r < 0 || start.c < 0 ||
        goal.r < 0 || goal.c < 0 || start.r >= n || start.c >= n ||
        goal.r >= n || goal.c >= n || grid[start.r][start.c] != 0 ||
        grid[goal.r][goal.c] != 0) return 0;

    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) {
            dist[r][c] = INF;
            parent[r][c] = (Point){-1, -1};
        }

    dist[start.r][start.c] = 0;

    for (int step = 0; step < n * n; step++) {
        int best = INF;
        Point current = {-1, -1};

        /* Select the unvisited cell with the smallest tentative distance. */
        for (int r = 0; r < n; r++)
            for (int c = 0; c < n; c++)
                if (!visited[r][c] && dist[r][c] < best) {
                    best = dist[r][c];
                    current = (Point){r, c};
                }

        if (current.r == -1) break;
        if (current.r == goal.r && current.c == goal.c) break;
        visited[current.r][current.c] = 1;

        for (int k = 0; k < 4; k++) {
            int nr = current.r + dr[k], nc = current.c + dc[k];
            if (nr < 0 || nc < 0 || nr >= n || nc >= n ||
                grid[nr][nc] != 0 || visited[nr][nc]) continue;

            int edge_cost = weights[nr][nc] > 0 ? weights[nr][nc] : 1;
            int candidate = best + edge_cost;
            if (candidate < dist[nr][nc]) {
                dist[nr][nc] = candidate;
                parent[nr][nc] = current;
            }
        }
    }

    if (dist[goal.r][goal.c] == INF) return 0;

    Point reverse_path[MAX_N * MAX_N];
    int count = 0;
    Point p = goal;
    while (!(p.r == start.r && p.c == start.c)) {
        if (count >= n * n) return 0;
        reverse_path[count++] = p;
        p = parent[p.r][p.c];
        if (p.r < 0) return 0;
    }
    reverse_path[count++] = start;

    for (int i = 0; i < count; i++)
        output[i] = reverse_path[count - 1 - i];

    *total_cost = dist[goal.r][goal.c];
    return count;
}
