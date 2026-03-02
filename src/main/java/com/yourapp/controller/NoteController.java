package com.yourapp.controller;

import com.yourapp.dto.ApiResponse;
import com.yourapp.model.Note;
import com.yourapp.model.User;
import com.yourapp.service.NoteService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/keep-notes")
@RequiredArgsConstructor
public class NoteController {

    private final NoteService noteService;

    /** GET /api/keep-notes — list all notes (pinned first, newest first) */
    @GetMapping
    public ResponseEntity<ApiResponse<List<Note>>> list(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(ApiResponse.success(noteService.getNotes(user.getId())));
    }

    /** GET /api/keep-notes/{id} */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<Note>> get(
            @AuthenticationPrincipal User user,
            @PathVariable String id) {
        return ResponseEntity.ok(ApiResponse.success(noteService.getNote(user.getId(), id)));
    }

    /** POST /api/keep-notes — create new note */
    @PostMapping
    public ResponseEntity<ApiResponse<Note>> create(
            @AuthenticationPrincipal User user,
            @RequestBody Map<String, String> body) {
        String title   = body.getOrDefault("title", "");
        String content = body.getOrDefault("content", "");
        String color   = body.get("color");
        return ResponseEntity.ok(ApiResponse.success(
                noteService.createNote(user.getId(), title, content, color)));
    }

    /** PUT /api/keep-notes/{id} — full or partial update */
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Note>> update(
            @AuthenticationPrincipal User user,
            @PathVariable String id,
            @RequestBody Map<String, Object> body) {
        String  title   = (String)  body.get("title");
        String  content = (String)  body.get("content");
        String  color   = (String)  body.get("color");
        Boolean pinned  = body.get("pinned") != null ? (Boolean) body.get("pinned") : null;
        return ResponseEntity.ok(ApiResponse.success(
                noteService.updateNote(user.getId(), id, title, content, color, pinned)));
    }

    /** POST /api/keep-notes/{id}/pin — toggle pin */
    @PostMapping("/{id}/pin")
    public ResponseEntity<ApiResponse<Note>> togglePin(
            @AuthenticationPrincipal User user,
            @PathVariable String id) {
        return ResponseEntity.ok(ApiResponse.success(noteService.togglePin(user.getId(), id)));
    }

    /** DELETE /api/keep-notes/{id} */
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(
            @AuthenticationPrincipal User user,
            @PathVariable String id) {
        noteService.deleteNote(user.getId(), id);
        return ResponseEntity.ok(ApiResponse.success(null));
    }
}
