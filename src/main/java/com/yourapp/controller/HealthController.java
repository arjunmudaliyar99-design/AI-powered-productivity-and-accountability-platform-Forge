package com.yourapp.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Lightweight health check endpoint.
 * GET /health → 200 "OK" (plain text)
 * Used by uptime monitors and load balancers.
 * No database or service dependencies - always returns OK if app is running.
 */
@RestController
@RequestMapping("/health")
public class HealthController {

    // Captured once at JVM startup. Every Render deploy restarts the JVM,
    // so this value changes with every deployment. Clients compare against
    // their stored value to detect new deploys and auto-reload.
    private static final String BUILD_VERSION = String.valueOf(System.currentTimeMillis());

    @GetMapping(produces = "text/plain")
    public String health() {
        return "OK";
    }

    /**
     * GET /health/version
     * Returns the server’s startup timestamp as a version token.
     * Called by dashboard.js every 30s with cache:no-store to detect new deploys.
     */
    @GetMapping(value = "/version", produces = "application/json")
    public ResponseEntity<?> version() {
        return ResponseEntity.ok(Map.of("version", BUILD_VERSION));
    }
}
