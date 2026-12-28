@behavior @backend
Feature: Conversation lifecycle

  Scenario: HTTP and WebSocket snapshots retain user and agent message dates
    When I compare conversation timestamps over HTTP and WebSocket
    Then HTTP and WebSocket snapshots retain user and agent message dates

  Scenario: A deleted bot cannot open a standing conversation
    When I open a standing conversation for a removed bot
    Then a deleted bot cannot open a standing conversation

  Scenario: A conversation completes a turn and retains its history after a backend restart
    When I restart after a completed conversation turn
    Then a conversation completes a turn and retains its history after a backend restart

  Scenario: Aborting a held turn cancels queued web prompts without replaying them after restart
    When I abort a held prompt with queued work
    Then aborting a held turn cancels queued web prompts without replaying them after restart

  Scenario: A Pi process crash becomes a visible conversation failure
    When Pi exits while handling a prompt
    Then a Pi process crash becomes a visible conversation failure

  Scenario: Invalid and missing-session commands never start Pi
    When I submit invalid session commands
    Then invalid and missing-session commands never start Pi

  Scenario: Queued prompts can be removed and edited without cancelling another session or admitted work
    When I change the queue while another session is active
    Then queued prompts can be removed and edited without cancelling another session or admitted work

  Scenario: Only owned completed visible answers become read and acknowledgements persist idempotently
    When I acknowledge foreign unfinished and completed answers
    Then only owned completed visible answers become read and acknowledgements persist idempotently
