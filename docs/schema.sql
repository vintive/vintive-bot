| table_name    | column_name     | data_type                | is_nullable |
| ------------- | --------------- | ------------------------ | ----------- |
| candidates    | id              | bigint                   | NO          |
| candidates    | slot_id         | bigint                   | YES         |
| candidates    | username        | text                     | NO          |
| candidates    | message         | text                     | YES         |
| candidates    | created_at      | timestamp with time zone | YES         |
| candidates    | is_valid        | boolean                  | YES         |
| chat_logs     | id              | bigint                   | NO          |
| chat_logs     | created_at      | timestamp with time zone | NO          |
| chat_logs     | username        | text                     | YES         |
| chat_logs     | message         | text                     | YES         |
| chat_logs     | is_winner       | boolean                  | YES         |
| orders        | id              | bigint                   | NO          |
| orders        | created_at      | timestamp with time zone | NO          |
| orders        | product_name    | text                     | YES         |
| orders        | buyer_name      | text                     | YES         |
| orders        | buyer_phone     | text                     | YES         |
| orders        | address         | text                     | YES         |
| orders        | detail_address  | text                     | YES         |
| orders        | depositor_name  | text                     | YES         |
| orders        | total_price     | integer                  | YES         |
| orders        | status          | text                     | YES         |
| orders        | owner_id        | uuid                     | YES         |
| orders        | product_id      | bigint                   | YES         |
| orders        | tracking_number | text                     | YES         |
| orders        | carrier         | text                     | YES         |
| product_slots | id              | bigint                   | NO          |
| product_slots | slot_number     | integer                  | NO          |
| product_slots | price           | integer                  | YES         |
| product_slots | status          | text                     | YES         |
| product_slots | stock_qty       | integer                  | YES         |
| product_slots | created_at      | timestamp with time zone | YES         |
| product_slots | image_url       | text                     | YES         |
| product_slots | description     | text                     | YES         |
| product_slots | name            | text                     | YES         |
| product_slots | reserved_at     | timestamp with time zone | YES         |
| product_slots | size            | text                     | YES         |
| product_slots | owner_id        | uuid                     | YES         |
| product_slots | payment_key     | uuid                     | YES         |
| products      | id              | bigint                   | NO          |
| products      | name            | text                     | NO          |
| products      | price           | bigint                   | NO          |
| products      | status          | text                     | NO          |
| products      | image_url       | text                     | NO          |
| profiles      | id              | uuid                     | NO          |
| profiles      | email           | text                     | YES         |
| profiles      | shop_name       | text                     | YES         |
| profiles      | instagram_id    | text                     | YES         |
| profiles      | bank_name       | text                     | YES         |
| profiles      | bank_account    | text                     | YES         |
| profiles      | account_holder  | text                     | YES         |
| profiles      | bot_status        | text                     | YES         |
| profiles      | created_at        | timestamp with time zone | YES         |
| profiles      | instagram_session | jsonb                    | YES         |
| raw_chat_logs | id              | bigint                   | NO          |
| raw_chat_logs | username        | text                     | NO          |
| raw_chat_logs | message         | text                     | YES         |
| raw_chat_logs | captured_at     | timestamp with time zone | YES         |
| raw_chat_logs | is_processed    | boolean                  | YES         |
| winning_bids  | id              | bigint                   | NO          |
| winning_bids  | slot_id         | bigint                   | YES         |
| winning_bids  | username        | text                     | NO          |
| winning_bids  | final_price     | integer                  | YES         |
| winning_bids  | phone_number    | text                     | YES         |
| winning_bids  | payment_status  | text                     | YES         |
| winning_bids  | dm_sent         | boolean                  | YES         |
| winning_bids  | won_at          | timestamp with time zone | YES         |
| winning_bids  | receiver_name   | text                     | YES         |
| winning_bids  | address         | text                     | YES         |
| winning_bids  | memo            | text                     | YES         |