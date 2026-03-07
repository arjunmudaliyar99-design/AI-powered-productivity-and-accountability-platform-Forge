package com.yourapp.repository;

import com.yourapp.model.Message;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MessageRepository extends MongoRepository<Message, String> {

    /** All messages between two users (both directions) */
    List<Message> findBySenderIdAndRecipientIdOrSenderIdAndRecipientIdOrderByCreatedAtAsc(
            String s1, String r1, String s2, String r2);

    /** All messages where current user is sender or recipient */
    List<Message> findBySenderIdOrRecipientIdOrderByCreatedAtDesc(
            String senderId, String recipientId);

    /** Unread messages for a recipient */
    List<Message> findByRecipientIdAndReadFalse(String recipientId);

    long countByRecipientIdAndReadFalse(String recipientId);

    void deleteAllBySenderIdOrRecipientId(String senderId, String recipientId);

    /** Delete all messages between two specific users (both directions) */
    void deleteAllBySenderIdAndRecipientIdOrSenderIdAndRecipientId(
            String s1, String r1, String s2, String r2);

    /** All messages for a task-specific discussion thread */
    List<Message> findByTaskIdOrderByCreatedAtAsc(String taskId);

    /**
     * Direct messages only (taskId is null) between two users — excludes task discussion messages.
     */
    @Query("{ $or: [ { senderId: ?0, recipientId: ?1, taskId: null }, { senderId: ?1, recipientId: ?0, taskId: null } ] }")
    List<Message> findDirectMessagesBetween(String userId1, String userId2);
}
