@behavior @isolated
Feature: Speech

  Scenario: Rejects disallowed speech input before reading credentials, including oversized chunked recordings
    When I submit disallowed speech requests
    Then Matato rejects disallowed speech input before reading credentials, including oversized chunked recordings

  Scenario: Explains credential and provider failures without revealing private details
    When the speech provider or credentials are unavailable
    Then Matato explains credential and provider failures without revealing private details

  Scenario: Rejects malformed or oversized transcripts without returning provider data
    When the transcription provider returns invalid data
    Then Matato rejects malformed or oversized transcripts without returning provider data

  Scenario: Both speech operations use the saved OpenAI token without provider setup
    When I save the speech token and restart
    Then both speech operations use the saved OpenAI token without provider setup

  Scenario: Bounds simultaneous speech requests across both operations and cancels admitted work on shutdown
    When I saturate speech capacity and shut down
    Then Matato bounds simultaneous speech requests across both operations and cancels admitted work on shutdown

  Scenario: Cancels the upstream operation on disconnect and releases a stalled request at the speech deadline
    When speech clients disconnect or reach the deadline
    Then Matato cancels the upstream operation on disconnect and releases a stalled request at the speech deadline
