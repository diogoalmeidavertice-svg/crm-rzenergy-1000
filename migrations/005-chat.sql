CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  room TEXT NOT NULL,
  sender_id INTEGER NOT NULL,
  sender_name TEXT NOT NULL,
  recipient_id INTEGER,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX chat_messages_room_idx ON chat_messages(room, id);
CREATE INDEX chat_messages_recipient_idx ON chat_messages(recipient_id, id);
CREATE INDEX chat_messages_sender_idx ON chat_messages(sender_id);

CREATE TABLE chat_reads (
  user_id INTEGER NOT NULL,
  room TEXT NOT NULL,
  last_read_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, room)
);
