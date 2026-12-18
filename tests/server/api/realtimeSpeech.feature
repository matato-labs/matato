@realtimeSpeech
Feature: Live call WebRTC negotiation
  Background:
    Given a protected speech gateway for WebRTC

  Scenario: Only the gateway authorizes a live call
    When the browser offers a live audio track
    Then the gateway returns only the SDP answer without caching
    And OpenAI receives a manual turn session with live transcription and realtime speech

  Scenario: Reject caller-supplied session options
    When the browser adds a model override to the offer
    Then the gateway rejects the offer before reading credentials

  Scenario: Do not reveal provider diagnostics in a failed negotiation
    When OpenAI rejects the WebRTC offer
    Then the browser receives a safe speech error
