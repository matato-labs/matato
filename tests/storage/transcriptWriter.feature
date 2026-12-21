@transcriptWriter
Feature: Continuing a saved transcript with Codex

  Scenario: A valid final record lacks a newline
    Given a Pi transcript ending without a newline
    When Codex appends a reply to the transcript
    Then reopening the transcript restores both messages in order
