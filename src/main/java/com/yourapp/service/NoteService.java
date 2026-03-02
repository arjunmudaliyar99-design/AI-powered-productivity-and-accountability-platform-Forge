package com.yourapp.service;

import com.yourapp.model.Note;
import com.yourapp.repository.NoteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class NoteService {

    private final NoteRepository noteRepository;

    public List<Note> getNotes(String userId) {
        return noteRepository.findByUserIdAndDeletedFalseOrderByPinnedDescCreatedAtDesc(userId);
    }

    public Note createNote(String userId, String title, String content, String color) {
        Note note = Note.builder()
                .userId(userId)
                .title(title != null ? title : "")
                .content(content != null ? content : "")
                .color(color)
                .createdAt(LocalDateTime.now())
                .build();
        return noteRepository.save(note);
    }

    public Note updateNote(String userId, String noteId, String title, String content, String color, Boolean pinned) {
        Note note = noteRepository.findByIdAndUserIdAndDeletedFalse(noteId, userId)
                .orElseThrow(() -> new RuntimeException("Note not found"));
        if (title   != null) note.setTitle(title);
        if (content != null) note.setContent(content);
        if (color   != null) note.setColor(color);
        if (pinned  != null) note.setPinned(pinned);
        note.setUpdatedAt(LocalDateTime.now());
        return noteRepository.save(note);
    }

    public void deleteNote(String userId, String noteId) {
        Note note = noteRepository.findByIdAndUserIdAndDeletedFalse(noteId, userId)
                .orElseThrow(() -> new RuntimeException("Note not found"));
        note.setDeleted(true);
        note.setUpdatedAt(LocalDateTime.now());
        noteRepository.save(note);
    }

    public Note getNote(String userId, String noteId) {
        return noteRepository.findByIdAndUserIdAndDeletedFalse(noteId, userId)
                .orElseThrow(() -> new RuntimeException("Note not found"));
    }

    public Note togglePin(String userId, String noteId) {
        Note note = noteRepository.findByIdAndUserIdAndDeletedFalse(noteId, userId)
                .orElseThrow(() -> new RuntimeException("Note not found"));
        note.setPinned(!note.isPinned());
        note.setUpdatedAt(LocalDateTime.now());
        return noteRepository.save(note);
    }
}
