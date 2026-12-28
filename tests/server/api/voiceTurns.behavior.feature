@behavior @backend
Feature: Voice turn receipts

  Scenario: Streams partial speech with the same turn ID as the voice receipt
    When a voice turn streams a partial answer
    Then Matato streams partial speech with the same turn ID as the voice receipt

  Scenario: Completed voice receipts remain available when all long poll slots are in use
    When a voice receipt completes while long polling is saturated
    Then completed voice receipts remain available when all long poll slots are in use
